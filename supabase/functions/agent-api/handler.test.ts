import assert from 'node:assert/strict'
import { handle } from './handler.ts'
import { hashToken } from '../_shared/agent/auth.ts'
import { analyzeResume, MAX_RESUME_MATCH_TEXT_LENGTH } from '../_shared/resume-match.ts'
import { fakePostgrest } from '../_shared/agent/testing/fake_postgrest.ts'

const ALICE = '11111111-1111-1111-1111-111111111111'
const BOB = '22222222-2222-2222-2222-222222222222'

async function setup() {
  const fake = fakePostgrest({
    api_keys: [
      { id: 'key-alice', user_id: ALICE, key_hash: await hashToken('op_alice') },
      { id: 'key-bob', user_id: BOB, key_hash: await hashToken('op_bob') },
    ],
    applications: [
      { id: 1, user_id: ALICE, is_archived: false, company_name: 'Stripe', job_title: 'Backend Engineer', status: 'applied', date_applied: '2026-10-01', deleted_at: null },
      { id: 2, user_id: ALICE, is_archived: false, company_name: 'Figma', job_title: 'Frontend Engineer', status: 'oa', date_applied: '2026-10-02', deleted_at: '2026-10-05T00:00:00Z' },
      { id: 3, user_id: BOB, is_archived: false, company_name: 'Stripe', job_title: 'Software Engineer', status: 'interview', date_applied: '2026-10-03', deleted_at: null },
    ],
    profiles: [
      { id: ALICE, resume_text: 'Java Scala' },
      { id: BOB, resume_text: 'Python React' },
    ],
    application_events: [
      { id: 1, application_id: 3, user_id: BOB, action: 'create', source: 'app', created_at: '2026-10-03' },
    ],
  })

  const call = async (method: string, path: string, { token = 'op_alice', body }: { token?: string | null; body?: unknown } = {}) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (token) headers.Authorization = `Bearer ${token}`
    const res = await handle(
      new Request(`http://localhost/agent-api${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
      }),
      fake.rest,
    )
    return { status: res.status, data: await res.json() }
  }

  return { ...fake, call }
}

// --- Auth -----------------------------------------------------------

Deno.test('rejects missing and unknown tokens', async () => {
  const { call } = await setup()
  assert.equal((await call('GET', '/applications', { token: null })).status, 401)
  assert.equal((await call('GET', '/applications', { token: 'op_nope' })).status, 401)
})

// --- Isolation ------------------------------------------------------

Deno.test('isolation: list returns only the caller\'s live rows', async () => {
  const { call } = await setup()
  const { status, data } = await call('GET', '/applications')
  assert.equal(status, 200)
  assert.deepEqual(data.map((r: { id: number }) => r.id), [1])
})

Deno.test('list can select the archive without changing direct access', async () => {
  const { call, tables } = await setup()
  tables.applications[0].is_archived = true
  assert.deepEqual((await call('GET', '/applications')).data, [])
  assert.equal((await call('GET', '/applications?archived=true')).data[0].id, 1)
  assert.equal((await call('GET', '/applications/1')).status, 200)
})

Deno.test('isolation: responses never include user_id', async () => {
  const { call } = await setup()
  const { data } = await call('GET', '/applications')
  assert.ok(!('user_id' in data[0]))
})

Deno.test('isolation: another user\'s application is not found for get, update, delete, restore, events', async () => {
  const { call, tables } = await setup()
  assert.equal((await call('GET', '/applications/3')).status, 404)
  assert.equal((await call('PATCH', '/applications/3', { body: { status: 'rejected' } })).status, 404)
  assert.equal((await call('DELETE', '/applications/3')).status, 404)
  assert.equal((await call('POST', '/applications/3/restore')).status, 404)
  assert.deepEqual((await call('GET', '/applications/3/events')).data, [])

  const bobs = tables.applications.find(r => r.id === 3)!
  assert.equal(bobs.status, 'interview')
  assert.equal(bobs.deleted_at, null)
})

Deno.test('isolation: search cannot widen the user filter', async () => {
  const { call } = await setup()
  for (const search of ['Stripe', 'x*,user_id.neq.foo)', 'a),or=(id.gt.0', '%', '*']) {
    const { status, data } = await call('GET', `/applications?search=${encodeURIComponent(search)}`)
    assert.equal(status, 200, search)
    assert.ok(data.every((r: { id: number }) => r.id === 1), `leak for search ${search}`)
  }
})

Deno.test('isolation: user_id in a create body is rejected', async () => {
  const { call, tables } = await setup()
  const { status } = await call('POST', '/applications', { body: { company_name: 'Evil', user_id: BOB } })
  assert.equal(status, 400)
  assert.equal(tables.applications.length, 3)
})

Deno.test('isolation: id, user_id and deleted_at cannot be patched', async () => {
  const { call } = await setup()
  for (const body of [{ user_id: BOB }, { id: 3 }, { deleted_at: null }]) {
    assert.equal((await call('PATCH', '/applications/1', { body })).status, 400, JSON.stringify(body))
  }
})

Deno.test('isolation: every read and write carries the caller\'s user filter', async () => {
  const { call, requests } = await setup()
  await call('GET', '/applications?search=stripe&status=applied&limit=5')
  await call('GET', '/applications/1')
  await call('PATCH', '/applications/1', { body: { notes: 'called recruiter' } })
  await call('DELETE', '/applications/1')
  await call('POST', '/applications/1/restore')
  await call('GET', '/applications/1/events')
  await call('POST', '/applications', { body: { company_name: 'Notion' } })

  const scoped = requests.filter(r => r.table === 'applications' || r.table === 'application_events')
  assert.ok(scoped.length >= 7)
  for (const r of scoped) {
    if (r.method === 'POST') {
      assert.equal((r.body as { user_id: string }).user_id, ALICE)
    } else {
      assert.deepEqual(r.params.getAll('user_id'), [`eq.${ALICE}`], `${r.method} ${r.table}`)
    }
    assert.equal(r.headers['x-offerplus-source'], 'agent-api')
    assert.equal(r.headers['x-offerplus-key-id'], 'key-alice')
  }
})

// --- Soft delete ----------------------------------------------------

Deno.test('soft delete hides the row, keeps it in the table, and restore brings it back', async () => {
  const { call, tables } = await setup()
  const del = await call('DELETE', '/applications/1')
  assert.equal(del.status, 200)
  assert.ok(tables.applications.find(r => r.id === 1)!.deleted_at)

  assert.equal((await call('GET', '/applications/1')).status, 404)
  assert.equal((await call('PATCH', '/applications/1', { body: { notes: 'x' } })).status, 404)
  assert.deepEqual((await call('GET', '/applications')).data, [])

  assert.equal((await call('POST', '/applications/1/restore')).status, 200)
  assert.equal((await call('GET', '/applications/1')).status, 200)
  assert.equal((await call('POST', '/applications/1/restore')).status, 404, 'restoring a live row')
})

// --- Validation -----------------------------------------------------

Deno.test('create applies defaults and returns 201', async () => {
  const { call } = await setup()
  const { status, data } = await call('POST', '/applications', { body: { company_name: 'Notion', job_title: 'SWE' } })
  assert.equal(status, 201)
  assert.equal(data.status, 'applied')
  assert.ok(data.date_applied)
})

Deno.test('rejects bad input with a 400 and a useful message', async () => {
  const { call } = await setup()
  const cases: [string, string, unknown, RegExp][] = [
    ['POST', '/applications', {}, /company_name is required/],
    ['POST', '/applications', { company_name: 'A', status: 'ghosted' }, /status must be one of/],
    ['POST', '/applications', { company_name: 'A', date_applied: 'yesterday' }, /ISO 8601/],
    ['POST', '/applications', { company_name: 42 }, /must be a string/],
    ['POST', '/applications', ['company_name'], /JSON object/],
    ['POST', '/applications', 'not json', /valid JSON/],
    ['PATCH', '/applications/1', {}, /No fields/],
    ['PATCH', '/applications/1', { notes: 'x'.repeat(10001) }, /at most 10000/],
  ]
  for (const [method, path, body, message] of cases) {
    const { status, data } = await call(method, path, { body })
    assert.equal(status, 400, JSON.stringify(body))
    assert.match(data.error, message)
  }
})

Deno.test('list validates status and limit', async () => {
  const { call, requests } = await setup()
  assert.equal((await call('GET', '/applications?status=ghosted')).status, 400)
  assert.equal((await call('GET', '/applications?limit=abc')).status, 400)
  assert.equal((await call('GET', '/applications?limit=0')).status, 400)
  assert.equal((await call('GET', '/applications?limit=5000')).status, 200)
  assert.equal(requests.at(-1)!.params.get('limit'), '300')
})

Deno.test('unknown routes and non-numeric ids return 404', async () => {
  const { call } = await setup()
  assert.equal((await call('GET', '/applications/abc')).status, 404)
  assert.equal((await call('GET', '/profiles')).status, 404)
  assert.equal((await call('PUT', '/applications/1')).status, 404)
  assert.equal((await call('GET', '/applications/1/restore')).status, 404)
  assert.equal((await call('DELETE', '/applications/1/events')).status, 404)
  assert.equal((await call('POST', '/applications/1/events')).status, 404)
  assert.equal((await call('GET', '/applications/1/')).status, 200)
  assert.equal((await call('GET', '/cooldowns/1/clear')).status, 404)
  assert.equal((await call('GET', '/saved-jobs')).status, 503)
})

//= openspec/changes/add-employer-cooldowns/specs/employer-cooldowns/spec.md#requirement-repeatable-updates
//# Saving the same employer for one owner SHALL update a single record across retries and case changes.
Deno.test('cooldown ownership, idempotency, unknown expiry and explicit clearing', async () => {
  const { call, tables } = await setup()
  const body = { company_name: 'Example Employer', starts_on: '2020-01-01', eligible_on: null, reason: 'Recruiter notice' }
  assert.equal((await call('POST','/cooldowns',{body:{...body,user_id:BOB}})).status,400)
  const first = await call('POST','/cooldowns',{body})
  assert.equal(first.status,201)
  assert.equal((await call('POST','/cooldowns',{body:{...body, company_name:' example employer '}})).data.id,first.data.id)
  assert.equal(tables.employer_cooldowns.length,1)
  assert.equal((await call('GET','/cooldowns/eligibility?company=EXAMPLE%20EMPLOYER')).data.blocked,true)
  assert.equal((await call('GET','/cooldowns',{token:'op_bob'})).data.length,0)
  assert.equal((await call('GET','/cooldowns/eligibility?company=Example%20Employer',{token:'op_bob'})).data.state,'untracked')
  assert.equal((await call('POST','/cooldowns/'+first.data.id+'/clear',{token:'op_bob',body:{confirm:true}})).status,404)
  assert.equal((await call('POST','/cooldowns/'+first.data.id+'/clear',{body:{confirm:false}})).status,400)
  assert.equal((await call('POST','/cooldowns/'+first.data.id+'/clear',{body:{confirm:true}})).status,200)
  assert.equal((await call('GET','/cooldowns/eligibility?company=Example%20Employer')).data.state,'cleared')
})

//= openspec/changes/integrate-resumegpt/specs/resume-analysis/spec.md#requirement-agent-access
//# The system SHALL expose resume matching to authenticated Agent API and MCP clients using the same matching semantics as the web interface.
Deno.test('resume analysis matches the shared engine and scopes profile lookup to the authenticated user', async () => {
  const { call, requests } = await setup()
  const body = { job_description: 'Java Scala' }
  const explicit = await call('POST', '/resume/analyze', { body: { ...body, resume_text: 'Java Python' } })
  assert.equal(explicit.status, 200)
  assert.deepEqual(explicit.data, analyzeResume('Java Python', body.job_description))
  assert.equal(requests.filter(r => r.table === 'profiles').length, 0)

  const alice = await call('POST', '/resume/analyze', { body })
  assert.equal(alice.status, 200)
  assert.deepEqual(alice.data, analyzeResume('Java Scala', body.job_description))

  const bob = await call('POST', '/resume/analyze', { token: 'op_bob', body })
  assert.equal(bob.status, 200)
  assert.deepEqual(bob.data, analyzeResume('Python React', body.job_description))
  const profileReads = requests.filter(r => r.table === 'profiles')
  assert.deepEqual(profileReads.map(r => r.params.get('id')), [`eq.${ALICE}`, `eq.${BOB}`])
  assert.ok(profileReads.every(r => r.method === 'GET' && r.params.get('select') === 'resume_text'))
  assert.ok(!('resume_text' in alice.data))
})

Deno.test('resume analysis rejects invalid or oversized payloads before reading profiles', async () => {
  const { call, requests } = await setup()
  const cases = [
    {},
    { job_description: '   ' },
    { job_description: 123 },
    { job_description: 'x'.repeat(MAX_RESUME_MATCH_TEXT_LENGTH + 1) },
    { job_description: 'Java', resume_text: null },
    { job_description: 'Java', resume_text: '   ' },
    { job_description: 'Java', resume_text: 'x'.repeat(MAX_RESUME_MATCH_TEXT_LENGTH + 1) },
    { job_description: 'Java', user_id: BOB },
    { job_description: 'Java', profile_id: BOB },
    'invalid JSON',
    ['Java'],
  ]
  for (const body of cases) {
    assert.equal((await call('POST', '/resume/analyze', { body })).status, 400)
  }
  assert.equal((await call('POST', '/resume/analyze', { token: null, body: { job_description: 'Java' } })).status, 401)
  assert.equal((await call('POST', '/resume/analyze', { body: { job_description: 'x'.repeat(300000) } })).status, 413)
  assert.equal(requests.filter(r => r.table === 'profiles').length, 0)
})

Deno.test('resume analysis accepts chunked JSON and releases the request stream', async () => {
  const { rest } = await setup()
  const input = { resume_text: 'Résumé Java', job_description: 'Résumé Java' }
  const bytes = new TextEncoder().encode(JSON.stringify(input))
  const split = bytes.indexOf(0xc3) + 1
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes.slice(0, split))
      controller.enqueue(bytes.slice(split))
      controller.close()
    },
  })
  // Node requires half duplex for streamed requests.
  const init = {
    duplex: 'half' as const,
    method: 'POST',
    headers: { Authorization: 'Bearer op_alice' },
    body,
  }
  const req = new Request('http://localhost/agent-api/resume/analyze', init)
  const res = await handle(req, rest)
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), analyzeResume(input.resume_text, input.job_description))
  assert.equal(req.body?.locked, false)
})

Deno.test('resume analysis returns a useful error when stored resume text is absent', async () => {
  const { call, tables } = await setup()
  tables.profiles = []
  const response = await call('POST', '/resume/analyze', { body: { job_description: 'Java' } })
  assert.equal(response.status, 422)
  assert.match(response.data.error, /No stored resume text/)
})

Deno.test('resume analysis sanitizes stored resume lookup failures', async () => {
  const { rest } = await setup()
  for (const profileFailure of [
    () => Response.json({ error: 'private upstream details' }, { status: 500 }),
    () => { throw new Error('private upstream details') },
  ]) {
    const response = await handle(new Request('http://localhost/agent-api/resume/analyze', {
      method: 'POST',
      headers: { Authorization: 'Bearer op_alice', 'Content-Type': 'application/json' },
      body: JSON.stringify({ job_description: 'Java' }),
    }), {
      request: async (path, init) => path.startsWith('/profiles?') ? profileFailure() : rest.request(path, init),
    })
    assert.equal(response.status, 502)
    assert.deepEqual(await response.json(), { error: 'Could not read your stored resume' })
  }
})

//= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-external-access
//# Referral data SHALL stay out of extension, MCP, AI and automatic messaging flows.
Deno.test('authenticated agent requests cannot discover private referrals or counts', async () => {
  const { call } = await setup()
  for (const path of ['/referrals', '/referral-contacts', '/referral-requests', '/referrals/count']) {
    assert.equal((await call('GET', path)).status, 404)
  }
})

Deno.test('resume API preserves technical phrases and ignores benefits copy', async () => {
  const { call } = await setup()
  const response = await call('POST', '/resume/analyze', { body: {
    resume_text: 'Java Spring Boot SQL', job_description: 'Required: Java, Spring Boot, SQL, Kafka. We offer competitive benefits. We are an equal opportunity employer.',
  } })
  assert.equal(response.status, 200)
  assert.equal(response.data.keywordCoverage, 75)
  assert.deepEqual(response.data.missingKeywords, ['kafka'])
})

//= openspec/changes/promote-saved-jobs/specs/saved-jobs/spec.md#requirement-cli-handoff
//# A personal API key SHALL save only the selected role for the key owner, reuse the bookmark on retry and leave extension permissions unchanged.
Deno.test('personal keys can only save validated roles through the bookmark endpoint', async () => {
  const { call } = await setup()
  const path = '/saved-jobs'
  const body = { company: 'Example', title: 'Engineer', link: 'https://example.test/role' }
  assert.equal((await call('POST', path, { token: 'op_unknown', body })).status, 401)
  for (const link of ['http://example.test/', 'https://user@example.test/', 'javascript:alert(1)', '']) {
    assert.equal((await call('POST', path, { body: { ...body, link } })).status, 400)
  }
  assert.equal((await call('POST', path + '/tailor', { body })).status, 503)
})

Deno.test('submission endpoints reject unauthenticated, extension, unapproved or oversized requests', async () => {
  const { call } = await setup()
  const endpoint = '/applications/1/resume-submission'
  for (const token of [null, 'ext_fake']) {
    assert.equal((await call('GET',endpoint,{token})).status,401)
    assert.equal((await call('POST',endpoint,{token,body:{}})).status,401)
  }
  assert.equal((await call('POST','/resume/versions',{body:{name:'Example',resume_text:'Test'}})).status,400)
  assert.equal((await call('POST',endpoint,{body:{file_base64:'A'.repeat(7010000)}})).status,413)
})
