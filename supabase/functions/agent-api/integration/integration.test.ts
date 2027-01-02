// Agent API against real Postgres + PostgREST. Started by run.sh; skipped
// when its environment is missing, so plain `deno test` stays offline.

import assert from 'node:assert/strict'
import { handle } from '../handler.ts'
import { hashToken } from '../../_shared/agent/auth.ts'
import { analyzeResume } from '../../_shared/resume-match.ts'
import { createRest } from '../../_shared/agent/rest.ts'

const env = (name: string) =>
  Deno.permissions.querySync({ name: 'env', variable: name }).state === 'granted' ? Deno.env.get(name) : undefined
const URL_ = env('AGENT_API_IT_URL')
const SECRET = env('AGENT_API_IT_JWT_SECRET')

const ALICE = '11111111-1111-1111-1111-111111111111'
const BOB = '22222222-2222-2222-2222-222222222222'

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

async function signJwt(claims: Record<string, unknown>): Promise<string> {
  const enc = new TextEncoder()
  const head = b64url(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })))
  const body = b64url(enc.encode(JSON.stringify({ ...claims, exp: Math.floor(Date.now() / 1000) + 3600 })))
  const key = await crypto.subtle.importKey('raw', enc.encode(SECRET!), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${head}.${body}`)))
  return `${head}.${body}.${b64url(sig)}`
}

// PostgREST is served at the root here, not under /rest/v1 as on Supabase.
const direct = (input: string, init?: RequestInit) => fetch(input.replace('/rest/v1', ''), init)

// Plain PostgREST call with a given JWT: the web app (user JWT) or an admin view (service role).
async function pg(jwt: string, method: string, path: string, body?: unknown) {
  const res = await fetch(`${URL_}${path}`, {
    method,
    headers: { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  return { status: res.status, data: text ? JSON.parse(text) : null }
}

Deno.test({
  name: 'agent API on real Postgres + PostgREST',
  ignore: !URL_ || !SECRET,
  async fn(t) {
    const service = await signJwt({ role: 'service_role' })
    const aliceWeb = await signJwt({ role: 'authenticated', sub: ALICE })
    const bobWeb = await signJwt({ role: 'authenticated', sub: BOB })
    const rest = createRest(URL_!, service, direct)

    const keys = await pg(service, 'POST', '/api_keys', [
      { user_id: ALICE, key_hash: await hashToken('op_alice'), name: 'alice' },
      { user_id: BOB, key_hash: await hashToken('op_bob'), name: 'bob' },
    ])
    assert.equal(keys.status, 201, JSON.stringify(keys.data))
    const aliceKeyId = keys.data.find((k: { name: string }) => k.name === 'alice').id

    const api = async (token: string, method: string, path: string, body?: unknown) => {
      const res = await handle(
        new Request(`http://localhost/agent-api${path}`, {
          method,
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
        rest,
      )
      return { status: res.status, data: await res.json() }
    }
    const events = async (id: number) =>
      (await pg(service, 'GET', `/application_events?application_id=eq.${id}&order=id.asc`)).data

    //= openspec/changes/add-employer-cooldowns/specs/employer-cooldowns/spec.md#requirement-private-employer-records
    //# The system SHALL store the employer, start date, optional earliest eligible date, reason or source, and notes in an owner-scoped record independent of applications.
    await t.step('private cooldowns and ambiguous employer eligibility', async () => {
      const historical = await Promise.all(['offer', 'rejected'].map(status =>
        api('op_alice', 'POST', '/applications', {company_name: 'Example Labs, Inc.', job_title: 'Engineer', status})))
      const body = { company_name: 'Example Labs, Inc.', starts_on: '2020-01-01', reason: 'Synthetic notice' }
      const saved = await api('op_alice', 'POST', '/cooldowns', body)
      assert.equal(saved.status, 201)
      const retried = await api('op_alice', 'POST', '/cooldowns', { ...body, company_name: 'EXAMPLE LABS, INC.' })
      assert.equal(retried.data.id, saved.data.id)
      assert.deepEqual((await pg(bobWeb, 'GET', '/employer_cooldowns')).data, [])
      assert.deepEqual((await pg(bobWeb, 'PATCH', '/employer_cooldowns?id=eq.' + saved.data.id, {reason:'other'})).data, [])
      assert.equal((await pg(bobWeb, 'POST', '/rpc/cooldown_needs_review', {owner_id: ALICE, company: 'Example Labs'})).data, false)
      assert.equal((await pg(aliceWeb, 'GET', '/employer_cooldowns')).data.length, 1)
      //= openspec/changes/add-employer-cooldowns/specs/employer-cooldowns/spec.md#requirement-employer-review
      //# The eligibility check SHALL block automation for a possible employer match until the user verifies the employer.
      const key = '/cooldowns/eligibility?company=Example%20Labs'
      assert.deepEqual((await api('op_alice', 'GET', key)).data, {state:'review_required', blocked:true})
      assert.equal((await api('op_bob', 'GET', key)).data.state, 'untracked')
      const clear = () => api('op_alice', 'POST', '/cooldowns/' + saved.data.id + '/clear', {confirm:true})
      const cleared = await clear()
      assert.ok(cleared.data.cleared_at)
      assert.equal((await clear()).data.cleared_at, cleared.data.cleared_at)
      assert.equal((await api('op_alice', 'GET', key)).data.state, 'untracked')
      for (const record of historical) {
        const path = '/applications/' + record.data.id
        assert.equal((await api('op_alice', 'GET', path)).data.status, record.data.status)
        await api('op_alice', 'DELETE', path)
      }
    })

    //= openspec/changes/integrate-resumegpt/specs/resume-analysis/spec.md#requirement-agent-access
    //# The system SHALL expose resume matching to authenticated Agent API and MCP clients using the same matching semantics as the web interface.
    await t.step('resume matching with stored profile text is scoped by the authenticated caller', async () => {
      const body = { job_description: 'Java Scala' }
      const alice = await api('op_alice', 'POST', '/resume/analyze', body)
      const bob = await api('op_bob', 'POST', '/resume/analyze', body)
      const explicit = await api('op_alice', 'POST', '/resume/analyze', { ...body, resume_text: 'Python React' })
      for (const result of [alice, bob, explicit]) assert.equal(result.status, 200)
      assert.deepEqual(alice.data, analyzeResume('Java Scala', body.job_description))
      assert.deepEqual(bob.data, analyzeResume('Python React', body.job_description))
      assert.deepEqual(explicit.data, bob.data)
      assert.equal((await api('op_alice', 'POST', '/resume/analyze', { ...body, profile_id: BOB })).status, 400)
      assert.deepEqual((await pg(aliceWeb, 'GET', '/profiles?id=eq.' + BOB)).data, [])
    })

    await t.step('archive is owner scoped, separate from deletion and reversible', async () => {
      const body = { company_name: 'ArchiveCo', date_applied: '2000-01-15', notes: 'Keep me' }
      const created = await pg(aliceWeb, 'POST', '/applications?select=*,is_archived', {
        ...body, user_id: ALICE, status: 'applied', job_title: 'Engineer',
      })
      assert.equal(created.status, 201, JSON.stringify(created.data))
      const app = created.data[0]
      assert.equal(app.is_archived, true)
      const path = '/applications?id=eq.' + app.id
      const archive = '/applications?archived=true'
      assert.deepEqual((await api('op_alice', 'GET', '/applications')).data, [])
      assert.equal((await api('op_alice', 'GET', archive)).data[0].id, app.id)
      assert.deepEqual((await api('op_bob', 'GET', archive)).data, [])
      const restore = (jwt: string) => pg(jwt, 'PATCH', path + '&is_archived=eq.true', { archive_exempt: true })
      assert.deepEqual((await restore(bobWeb)).data, [])
      const restored = await restore(aliceWeb)
      assert.equal(restored.status, 200, JSON.stringify(restored.data))
      assert.equal(restored.data[0].notes, body.notes)
      assert.equal(restored.data[0].status, 'applied')
      assert.deepEqual((await api('op_alice', 'GET', archive)).data, [])
      assert.equal((await api('op_alice', 'GET', '/applications')).data[0].id, app.id)
      assert.equal((await events(app.id)).length, 2)
      await api('op_alice', 'DELETE', '/applications/' + app.id)
      assert.deepEqual((await api('op_alice', 'GET', archive)).data, [])
    })

    let stripe = 0, figma = 0, bobs = 0

    await t.step('create, list, search and filter through real PostgREST syntax', async () => {
      const a = await api('op_alice', 'POST', '/applications', { company_name: 'Stripe', job_title: 'Backend Engineer', date_applied: new Date(Date.now() - 86400000).toISOString() })
      const b = await api('op_alice', 'POST', '/applications', { company_name: 'Figma', job_title: 'Frontend Engineer', status: 'oa', date_applied: new Date().toISOString() })
      const c = await api('op_bob', 'POST', '/applications', { company_name: 'Stripe', job_title: 'Software Engineer' })
      for (const r of [a, b, c]) assert.equal(r.status, 201, JSON.stringify(r.data))
      ;[stripe, figma, bobs] = [a.data.id, b.data.id, c.data.id]
      assert.ok(!('user_id' in a.data))

      const all = await api('op_alice', 'GET', '/applications')
      assert.deepEqual(all.data.map((r: { id: number }) => r.id), [figma, stripe], 'newest first, alice only')

      const search = await api('op_alice', 'GET', '/applications?search=' + encodeURIComponent('stripe engineer'))
      assert.equal(search.status, 200)
      const byCompany = await api('op_alice', 'GET', '/applications?search=stri')
      assert.deepEqual(byCompany.data.map((r: { id: number }) => r.id), [stripe])

      const injected = await api('op_alice', 'GET', '/applications?search=' + encodeURIComponent('x*,user_id.neq.0)'))
      assert.equal(injected.status, 200)
      assert.deepEqual(injected.data, [])

      const oa = await api('op_alice', 'GET', '/applications?status=oa')
      assert.deepEqual(oa.data.map((r: { id: number }) => r.id), [figma])
    })

    await t.step('isolation: bob cannot read or change alice\'s application', async () => {
      assert.equal((await api('op_bob', 'GET', `/applications/${stripe}`)).status, 404)
      assert.equal((await api('op_bob', 'PATCH', `/applications/${stripe}`, { status: 'rejected' })).status, 404)
      assert.equal((await api('op_bob', 'DELETE', `/applications/${stripe}`)).status, 404)
      assert.deepEqual((await api('op_bob', 'GET', `/applications/${stripe}/events`)).data, [])

      const row = (await pg(service, 'GET', `/applications?id=eq.${stripe}`)).data[0]
      assert.equal(row.status, 'applied')
      assert.equal(row.deleted_at, null)
      assert.equal(row.user_id, ALICE)
    })

    await t.step('trigger records agent updates with source and key', async () => {
      const r = await api('op_alice', 'PATCH', `/applications/${stripe}`, { status: 'interview' })
      assert.equal(r.status, 200, JSON.stringify(r.data))
      const ev = (await events(stripe)).at(-1)
      assert.equal(ev.action, 'update')
      assert.equal(ev.source, 'agent-api')
      assert.equal(ev.api_key_id, aliceKeyId)
      assert.equal(ev.user_id, ALICE)
      assert.equal(ev.before.status, 'applied')
      assert.equal(ev.after.status, 'interview')
    })

    await t.step('no-op updates do not add history', async () => {
      const before = (await events(stripe)).length
      await api('op_alice', 'PATCH', `/applications/${stripe}`, { status: 'interview' })
      assert.equal((await events(stripe)).length, before)
    })

    await t.step('web app writes are recorded with source app', async () => {
      const r = await pg(aliceWeb, 'PATCH', `/applications?id=eq.${stripe}`, { notes: 'from the web app' })
      assert.equal(r.status, 200, JSON.stringify(r.data))
      const ev = (await events(stripe)).at(-1)
      assert.equal(ev.source, 'app')
      assert.equal(ev.api_key_id, null)
    })

    await t.step('soft delete hides the row from the web app and restore brings it back', async () => {
      assert.equal((await api('op_alice', 'DELETE', `/applications/${figma}`)).status, 200)
      assert.equal((await events(figma)).at(-1).action, 'delete')

      assert.deepEqual((await pg(aliceWeb, 'GET', `/applications?id=eq.${figma}`)).data, [], 'hidden by RLS')
      assert.ok((await pg(service, 'GET', `/applications?id=eq.${figma}`)).data[0].deleted_at, 'still stored')
      assert.equal((await api('op_alice', 'GET', `/applications/${figma}`)).status, 404)

      const web = await pg(aliceWeb, 'PATCH', `/applications?id=eq.${figma}`, { notes: 'edit a deleted row' })
      assert.deepEqual(web.data, [], 'web app cannot edit a deleted row')

      assert.equal((await api('op_alice', 'POST', `/applications/${figma}/restore`)).status, 200)
      assert.equal((await events(figma)).at(-1).action, 'restore')
      assert.equal((await pg(aliceWeb, 'GET', `/applications?id=eq.${figma}`)).data.length, 1)
    })

    await t.step('events are readable only by their owner and never writable by users', async () => {
      const mine = (await pg(aliceWeb, 'GET', '/application_events')).data
      assert.ok(mine.length > 0)
      assert.ok(mine.every((e: { user_id: string }) => e.user_id === ALICE))

      const theirs = (await pg(bobWeb, 'GET', `/application_events?application_id=eq.${stripe}`)).data
      assert.deepEqual(theirs, [])

      const forged = await pg(aliceWeb, 'POST', '/application_events', { application_id: bobs, user_id: ALICE, action: 'create' })
      assert.ok(forged.status >= 400, `forged event accepted: ${forged.status}`)

      const viaApi = await api('op_alice', 'GET', `/applications/${stripe}/events`)
      assert.equal(viaApi.status, 200)
      assert.deepEqual(viaApi.data.map((e: { action: string }) => e.action), ['update', 'update', 'create'])
    })

    await t.step('history outlives a hard delete from the web app', async () => {
      const del = await pg(aliceWeb, 'DELETE', `/applications?id=eq.${stripe}`)
      assert.equal(del.status, 200, JSON.stringify(del.data))
      const ev = (await events(stripe)).at(-1)
      assert.equal(ev.action, 'hard_delete')
      assert.equal(ev.before.company_name, 'Stripe')
    })
    await t.step('swelist saves are isolated, idempotent and do not apply', async () => {
      const save = async () => handle(new Request('http://localhost/agent-api/saved-jobs', {
        method: 'POST',
        headers: { Authorization: 'Bearer op_alice', 'User-Agent': 'swelist', 'Content-Type': 'application/json' },
        body: JSON.stringify({ owner_id: BOB, title: 'Dev', company: 'Example', link: 'https://example.test/swe' }),
      }), rest)
      const first = await save()
      assert.equal(first.status, 200)
      const { id } = await first.json()
      assert.ok(id)
      assert.deepEqual(await (await save()).json(), { id })
      const path = '/saved_jobs?id=eq.' + id + '&select=source,user_id,application_id'
      assert.deepEqual((await pg(aliceWeb, 'GET', path)).data, [{ source: 'swelist', user_id: ALICE, application_id: null }])
      assert.deepEqual((await pg(bobWeb, 'GET', path)).data, [])
    })

    //= openspec/changes/confirm-resume-submissions/specs/resume-submissions/spec.md#requirement-receipt-recording
    //# The system SHALL atomically link and confirm one owned employer event per authorized receipt key and return its date and verified original checksum when available.
    await t.step('receipt, web confirmation, retries and private original', async () => {
      const app = (
        await api('op_alice', 'POST', '/applications', {
          job_title: 'Tester',
          company_name: 'Example',
          status: 'applied',
        })
      ).data
      const path = '/applications/' + app.id + '/resume-submission'
      const read = async () => (await api('op_alice', 'GET', path)).data
      assert.equal((await read()).submission, null)
      const snapshot = { name: 'Test', resume_text: 'Synthetic', confirm: true }
      const version = (await api('op_alice', 'POST', '/resume/versions', snapshot)).data
      const foreign = (await api('op_bob', 'POST', '/resume/versions', snapshot)).data
      const pdf = '%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF'
      const original = { file_name: 'test.pdf', file_base64: btoa(pdf), sha256: await hashToken(pdf) }
      const details = { version_id: version.id, occurred_on: '2025-04-01', method: 'Portal', requisition: 'R1' }
      const input = { ...details, ...original, confirm: true, idempotency_key: crypto.randomUUID() }
      const record = (fields = {}) => api('op_alice', 'POST', path, { ...input, ...fields })
      const history = async () =>
        (await pg(aliceWeb, 'GET', '/resume_events?select=id,kind&application_id=eq.' + app.id)).data
      assert.equal((await api('op_bob', 'GET', path)).status, 404)
      assert.equal((await api('op_bob', 'POST', path, input)).status, 404)
      assert.equal((await record({ version_id: foreign.id })).status, 404)
      for (const invalid of [
        { confirm: false },
        { file_name: '../test.pdf' },
        { sha256: '0'.repeat(64) },
        { file_base64: btoa('fake') },
        { file_name: 'test.docx' },
        { occurred_on: '2025-02-30' },
        { user_id: BOB },
      ]) {
        const denied = await record(invalid)
        assert.equal(denied.status, 400)
        assert.ok(!JSON.stringify(denied.data).includes(original.file_base64))
      }
      assert.deepEqual(await history(), [])
      assert.equal((await read()).linked_version_id, null)
      const event = {
        user_id: ALICE,
        application_id: app.id,
        employer: 'Example',
        role: 'Tester',
        description: '',
        version_name: version.name,
        resume_text: snapshot.resume_text,
        ...details,
      }
      const web = await pg(aliceWeb, 'POST', '/resume_events?select=id,checksum', {
        ...event,
        file_name: original.file_name,
        document: '\\x' + Array.from(pdf, (c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join(''),
      })
      assert.equal(web.status, 201)
      await pg(aliceWeb, 'POST', '/resume_events', { ...event, kind: 'recruiter' })
      const pointer = { user_id: ALICE, application_id: app.id, resume_version_id: version.id }
      assert.equal((await pg(aliceWeb, 'POST', '/resume_confirmations', pointer)).status, 201)
      assert.equal((await history()).length, 2)
      const first = (await read()).submission
      assert.equal(first.event_id, web.data[0].id)
      assert.equal(first.occurred_on, details.occurred_on)
      assert.equal(first.sha256, original.sha256)
      assert.equal(first.provenance, 'original')

      const [one, two] = await Promise.all([record(), record()])
      assert.equal(one.status, 200)
      assert.deepEqual(one, two)
      assert.notEqual(one.data.recorded_event_id, first.event_id)
      const state = await read()
      assert.equal(state.linked_version_id, version.id)
      assert.deepEqual(state.submission, {
        ...details,
        file_name: original.file_name,
        sha256: original.sha256,
        provenance: 'original',
        event_id: one.data.recorded_event_id,
        idempotency_key: input.idempotency_key,
      })
      const joined =
        '/resume_confirmations?select=resume_versions(id,name),resume_events(id,file_name,checksum,document)&application_id=eq.' +
        app.id
      const row = (await pg(aliceWeb, 'GET', joined)).data[0]
      assert.equal(row.resume_versions.id, version.id)
      assert.equal(row.resume_events.id, state.submission.event_id)
      assert.equal(row.resume_events.checksum, original.sha256)
      assert.ok(row.resume_events.document.startsWith('\\x25504446'))
      assert.deepEqual((await pg(bobWeb, 'GET', joined)).data, [])
      assert.deepEqual((await pg(bobWeb, 'GET', '/resume_events?id=eq.' + state.submission.event_id)).data, [])
      const correction = { method: 'Email', occurred_on: '2025-03-31', correction: 'Corrected receipt' }
      await pg(aliceWeb, 'PATCH', '/resume_events?id=eq.' + state.submission.event_id, correction)
      const replay = await record()
      assert.equal(replay.data.recorded_event_id, state.submission.event_id)
      assert.equal(replay.data.submission.occurred_on, correction.occurred_on)
      assert.equal(replay.data.submission.method, correction.method)
      assert.equal((await record({ method: correction.method, occurred_on: correction.occurred_on })).status, 409)
      const rpc = {
        p_owner: ALICE,
        p_application: app.id,
        p_version: version.id,
        p_key: crypto.randomUUID(),
        p_confirm: true,
        p_date: '2025-04-02',
        p_method: 'Email',
        p_requisition: 'R2',
      }
      assert.equal((await pg(bobWeb, 'POST', '/rpc/record_resume_submission', rpc)).data, null)
      assert.equal(
        (await pg(bobWeb, 'POST', '/rpc/get_resume_submission', { p_owner: ALICE, p_application: app.id })).data,
        null,
      )
      const later = await pg(aliceWeb, 'POST', '/rpc/record_resume_submission', rpc)
      assert.equal(later.data.submission.provenance, 'text_only')
      assert.equal(later.data.submission.sha256, null)
      assert.equal((await record()).data.recorded_event_id, state.submission.event_id)
      assert.equal((await read()).submission.event_id, later.data.recorded_event_id)
      assert.equal((await history()).length, 4)
      await api('op_alice', 'DELETE', '/applications/' + app.id)
      assert.equal((await api('op_alice', 'GET', path)).status, 404)
      assert.equal((await record()).status, 404)
    })

    await t.step('Chrome consent, two-user isolation, concurrent conversion and revocation', async () => {
      const redirect_uri = 'https://' + 'a'.repeat(32) + '.chromiumapp.org/offerplus'
      const verifier = 'b'.repeat(64)
      const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))
      const config = {
        redirects: [redirect_uri],
        user: async (token: string) => token === aliceWeb ? ALICE : token === bobWeb ? BOB : null,
      }
      const call = async (token: string, path: string, body?: unknown) => {
        const response = await handle(new Request('http://localhost/agent-api' + path, {
          method: body ? 'POST' : 'GET',
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }), rest, config)
        return {status: response.status, data: await response.json()}
      }
      async function grant(jwt: string) {
        const auth = await call(jwt, '/auth/extension/authorize', {redirect_uri, challenge})
        assert.equal(auth.status, 200)
        const exchange = () => call('', '/auth/extension/exchange', {redirect_uri, verifier, code: auth.data.code})
        const responses = await Promise.all([exchange(),exchange()])
        assert.deepEqual(responses.map(r=>r.status).sort(), [200,401])
        return responses.find(r=>r.status===200)!.data.access
      }
      const alice = await grant(aliceWeb)
      const bob = await grant(bobWeb)
      const job = {link:'https://jobs.lever.co/acme/789', platform:'Lever', company:'Acme', title:'Dev'}
      const save = () => call(alice,'/saved-jobs',job)
      const saves = await Promise.all(Array.from({ length: 8 }, save))
      const [one] = saves
      for (const saved of saves) {
        assert.equal(saved.status, 200)
        assert.ok(saved.data.id)
        assert.equal(saved.data.id, one.data.id)
      }
      assert.deepEqual((await call(bob,'/saved-jobs')).data,[])
      assert.equal((await call(alice,'/jobs/check',job)).data.history.saved_id,one.data.id)
      const path = '/saved-jobs/'+one.data.id+'/apply'
      const body = {submitted:'2026-01-01T00:00:00Z',confirmed:true}
      assert.equal((await call(bob,path,body)).status,404)
      const [first,retry] = await Promise.all([call(alice,path,body),call(alice,path,body)])
      assert.equal(first.status,200)
      assert.equal(retry.status,200)
      assert.ok(first.data.id)
      assert.equal(first.data.id,retry.data.id)
      const history = await events(first.data.id)
      assert.equal(history.length,1)
      assert.equal(history[0].source,'chrome-extension')
      assert.equal((await call(alice,'/jobs/check',job)).data.history.application_id,first.data.id)
      await pg(aliceWeb,'POST','/rpc/revoke_chrome_grants',{})
      assert.equal((await call(alice,'/saved-jobs')).status,401)
      assert.equal((await call(bob,'/saved-jobs')).status,200)
    })

    await t.step('paired MCP checks grant audience and commits one owner-approved request across retries', async () => {
      const local = 'mcp_' + await hashToken(crypto.randomUUID())
      const pair = await pg(aliceWeb, 'POST', '/rpc/mcp_pair', {
        p_expected: ALICE, p_challenge: await hashToken(local), p_scopes: ['applications'], p_allow: true,
      })
      assert.equal(pair.status, 200)
      const call = (name: string, body = {}) => api(local, 'POST', '/mcp/' + name, body)
      assert.equal((await call('status')).status, 401)
      assert.equal((await call('activate', { id: pair.data })).status, 200)
      assert.equal((await call('activate', { id: pair.data })).status, 401)
      assert.equal((await api(local, 'GET', '/applications')).status, 401)
      assert.equal((await call('save_resume_version')).status, 403)
      const request = {
        company_name: 'Synthetic', job_title: 'Local', status: 'applied', date_applied: new Date().toISOString(),
        confirm: true, idempotency_key: crypto.randomUUID(),
      }
      const propose = () => call('create_application', request)
      assert.equal((await propose()).data.state, 'pending')
      const decide = (jwt: string) => pg(jwt, 'POST', '/rpc/mcp_decide', {
        p_connection: pair.data, p_key: request.idempotency_key, p_allow: true, p_target: null,
      })
      assert.ok((await decide(bobWeb)).status >= 400)
      const [first, retry] = await Promise.all([decide(aliceWeb), decide(aliceWeb)])
      assert.equal(first.data.state, 'approved')
      assert.deepEqual(first.data, retry.data)
      const id = first.data.application_id
      assert.equal((await propose()).data.application_id, id)
      assert.equal((await events(id)).length, 1)
      assert.equal((await call('get_application', { id })).data.job_title, 'Local')
      assert.equal((await api('op_bob', 'GET', '/applications/' + id)).status, 404)
      await pg(aliceWeb, 'POST', '/rpc/mcp_disconnect', { p_id: pair.data })
      assert.equal((await call('get_application', { id })).status, 401)
    })
  },
})
