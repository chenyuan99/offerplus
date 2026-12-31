import assert from 'node:assert/strict'
import type { Rest } from '../_shared/agent/rest.ts'
import { pkce } from './extension.ts'
import { handle } from './handler.ts'

const redirect_uri = 'https://' + 'a'.repeat(32) + '.chromiumapp.org/offerplus'
const userId = '11111111-1111-1111-1111-111111111111'
const job = { title: 'Dev', company: 'Example', platform: 'Other', link: 'https://example.test/jobs/42' }
const config = {
  redirects: [redirect_uri],
  user: (token: string) => Promise.resolve(token === 'signed-in' ? userId : null),
}
const verifier = 'a'.repeat(64)

function fixture(redirects = config.redirects) {
  let grant: Record<string, unknown> | null = null
  let failure = ''
  let state = 'active'
  let lastBody: unknown
  const rest: Rest = {
    async request(path, init = {}) {
      const url = new URL('https://db.test' + path)
      const rows = (data: unknown) => Response.json(data)
      if (path.startsWith('/extension_grants')) {
        if (init.method === 'POST') {
          grant = { id: 'key', ...(init.body as object) }
          return rows([grant])
        }
        if (!grant) return rows([])
        for (const [name, term] of url.searchParams) {
          if (term.startsWith('eq.') && grant[name] !== term.slice(3)) return rows([])
          if (term.startsWith('gt.') && String(grant[name]) <= term.slice(3)) return rows([])
        }
        if (init.method === 'PATCH') Object.assign(grant, init.body)
        if (init.method === 'DELETE') grant = null
        return rows([grant])
      }
      if (failure && path.includes(failure)) return new Response('', { status: 500 })
      if (path.startsWith('/saved_jobs?')) {
        assert.equal(url.searchParams.get('user_id'), 'eq.' + userId)
        assert.equal(url.searchParams.get('order'), 'created_at.desc')
        return rows([{ id: 'owned' }])
      }
      if (path.startsWith('/employer_cooldowns?')) {
        assert.ok(path.includes('user_id=eq.' + userId))
        return rows(state === 'active' ? [{ starts_on: '2000-01-01', eligible_on: '2099-01-01' }] : [])
      }
      if (path.endsWith('/cooldown_needs_review')) return rows(state === 'alias')
      if (path.endsWith('/employer_filings')) return rows({ filings: 2, employer: 'example' })
      lastBody = init.body
      if (path.endsWith('/posting_history')) return rows({ possible_id: 8 })
      if (path.endsWith('/record_posting')) return rows(state === 'recorded' ? 42 : null)
      if (path.endsWith('/tailor_posting')) return rows({ applicationId: 42 })
      if (path.endsWith('/tailor_reviewed_posting'))
        return state === 'conflict' ? new Response('', { status: 409 }) : rows({ applicationId: 42 })
      if (path.endsWith('/save_posting')) return rows(state === 'missing' ? [] : { id: 'saved' })
      throw new Error('unexpected route')
    },
  }
  function call(path: string, body: unknown, token = 'signed-in') {
    return handle(
      new Request('https://example.test/functions/v1/agent-api' + path, {
        method: body === undefined ? 'GET' : 'POST',
        body: JSON.stringify(body),
        headers: { Authorization: 'Bearer ' + token },
      }),
      rest,
      { ...config, redirects },
    )
  }
  async function issue() {
    const response = await call('/auth/extension/authorize', {
      redirect_uri,
      challenge: await pkce(verifier),
    })
    assert.equal(response.status, 200)
    return (await response.json()).code
  }
  async function login() {
    const code = await issue()
    const response = await call('/auth/extension/exchange', { redirect_uri, verifier, code })
    assert.equal(response.status, 200)
    return (await response.json()).access
  }
  return {
    call,
    issue,
    login,
    get grant() {
      return grant!
    },
    get lastBody() {
      return lastBody
    },
    fail: (name: string) => (failure = name),
    mode: (name: string) => (state = name),
  }
}

//= openspec/changes/add-chrome-extension/specs/chrome-extension/spec.md#requirement-account-authorization
//# The system SHALL bind extension access to the consenting account and enforce the approved scopes and session lifetime on each operation.
Deno.test('consent, callback, PKCE, replay, expiration, scopes and logout', async () => {
  const db = fixture()
  const challenge = await pkce(verifier)
  assert.equal(
    (await db.call('/auth/extension/authorize', { redirect_uri, challenge }, 'invalid')).status,
    401,
  )
  assert.equal(
    (await db.call('/auth/extension/authorize', { redirect_uri: redirect_uri + 'x', challenge })).status,
    403,
  )
  const code = await db.issue()
  const exchange = (v: string) => db.call('/auth/extension/exchange', { redirect_uri, code, verifier: v })
  assert.equal((await exchange('wrong')).status, 401)
  const { access } = await (await exchange(verifier)).json()
  assert.match(access, /^ext_/)
  assert.ok(!JSON.stringify(db.grant).includes(access))
  assert.equal((await exchange(verifier)).status, 401)
  assert.equal((await db.call('/applications', job, access)).status, 401)
  assert.deepEqual(await (await db.call('/auth/extension/panel', {}, access)).json(), { grantId: 'key' })
  db.grant.scopes = []
  assert.equal((await db.call('/auth/extension/panel', {}, access)).status, 403)
  assert.equal((await db.call('/saved-jobs', job, access)).status, 403)
  db.grant.expires_at = '2001-01-01'
  assert.equal((await db.call('/saved-jobs', job, access)).status, 401)
  const token = await db.login()
  assert.equal((await db.call('/auth/extension/revoke', {}, token)).status, 200)
  assert.equal((await db.call('/jobs/check', job, token)).status, 401)
})

Deno.test('pausing Chrome blocks existing sessions and new consent until grants are rotated', async () => {
  const redirects = [redirect_uri]
  const db = fixture(redirects)
  const token = await db.login()
  redirects.length = 0
  assert.equal((await db.call('/saved-jobs', job, token)).status, 503)
  assert.equal((await db.call('/auth/extension/authorize', { redirect_uri, challenge: await pkce(verifier) })).status, 503)
  assert.equal(db.lastBody, undefined)
  redirects.push(redirect_uri.replace('a'.repeat(32), 'b'.repeat(32)))
  assert.equal((await db.call('/jobs/check', job, token)).status, 401)
  // Simulate an administrator invalidating the old grant before restoring the callback.
  db.grant.expires_at = '2001-01-01'
  redirects[0] = redirect_uri
  assert.equal((await db.call('/jobs/check', job, token)).status, 401)
  assert.equal((await db.call('/jobs/check', job, await db.login())).status, 200)
})

Deno.test('owner is derived from grant, confirmed conversion rejects a foreign bookmark', async () => {
  const db = fixture(),
    access = await db.login()
  const save = await db.call('/saved-jobs', { ...job, owner_id: 'foreign' }, access)
  assert.equal(save.status, 200)
  assert.deepEqual(db.lastBody, { ...job, owner_id: userId })
  const route = '/saved-jobs/' + userId + '/apply'
  const submitted = new Date().toISOString()
  assert.equal((await db.call(route, { submitted }, access)).status, 400)
  assert.equal((await db.call(route, { submitted, confirmed: true }, access)).status, 404)
  assert.deepEqual(db.lastBody, { owner_id: userId, bookmark: userId, submitted })
})

//= openspec/changes/add-chrome-extension/specs/chrome-extension/spec.md#requirement-independent-job-checks
//# The extension SHALL present cooldowns, historical filings and sponsorship language as independent evidence and identify unavailable checks.
Deno.test('checks distinguish missing, review, restricted and failed results', async () => {
  const db = fixture(),
    access = await db.login()
  const check = async () => (await db.call('/jobs/check', job, access)).json()
  assert.equal((await check()).cooldown.state, 'active')
  db.mode('alias')
  assert.equal((await check()).cooldown.state, 'review_required')
  db.mode('none')
  assert.equal((await check()).cooldown.state, 'untracked')
  db.fail('posting_history')
  assert.equal((await check()).history.state, 'unavailable')
  db.fail('employer_cooldowns')
  const result = await check()
  assert.equal(result.history.possible_id, 8)
  assert.equal(result.cooldown.state, 'unavailable')
  assert.equal(result.filings.filings, 2)
})

Deno.test('description transfer binds the grant owner and requires review', async () => {
  const db = fixture()
  const access = await db.login()
  const input = { ...job, owner_id: 'foreign', reviewed:'Reviewed requirements' }
  const path = '/saved-jobs/tailor'
  assert.equal((await db.call(path,input,access)).status,400)
  assert.equal((await db.call(path,{...input,confirmed:true},access)).status,200)
  assert.deepEqual(db.lastBody,{...job,owner_id:userId,reviewed:input.reviewed})
  db.grant.expires_at='2001-01-01'
  assert.equal((await db.call(path,{...input,confirmed:true},access)).status,401)
})

Deno.test('panel transfer requires review and checked IDs, keeps the grant owner and surfaces a conflict', async () => {
  const db = fixture()
  const access = await db.login()
  const input = { ...job, reviewed: 'Approved', confirmed: true }
  const path = '/saved-jobs/tailor-reviewed'
  const expected = { application_id: 42, possible_id: null, saved_id: null }
  assert.equal((await db.call(path, input, access)).status, 400)
  assert.equal((await db.call(path, { ...input, expected, confirmed: false }, access)).status, 400)
  assert.equal((await db.call(path, { ...input, expected, owner_id: 'foreign' }, access)).status, 200)
  assert.deepEqual(db.lastBody, { ...job, owner_id: userId, reviewed: input.reviewed, expected })
  db.mode('conflict')
  assert.equal((await db.call(path, { ...input, expected }, access)).status, 409)
  db.grant.scopes = ['saved_jobs:write', 'applications:read', 'resume_description:write']
  assert.equal((await db.call(path, { ...input, expected }, access)).status, 403)
})

Deno.test('saved jobs and employer summaries require separate scopes and recover after a lookup error', async () => {
  const db = fixture()
  const access = await db.login()
  const get = (path: string) => db.call(path, undefined, access)
  const summary = '/h1b/employer-summary?company=Example'
  db.grant.scopes = ['h1b:read']
  assert.equal((await get('/saved-jobs')).status, 403)
  assert.equal((await get('/h1b/employer-summary')).status, 400)
  assert.deepEqual(await (await get(summary)).json(), { filings: 2, employer: 'example' })
  db.grant.scopes = ['saved_jobs:read']
  assert.equal((await get(summary)).status, 403)
  db.fail('saved_jobs')
  assert.equal((await get('/saved-jobs')).status, 502)
  db.fail('')
  assert.deepEqual(await (await get('/saved-jobs?user_id=foreign')).json(), [{ id: 'owned' }])
})

Deno.test('malformed bookmarks never reach storage and an empty save response is not a confirmation', async () => {
  const db = fixture()
  const authorize = '/auth/extension/authorize'
  assert.equal((await db.call(authorize, { redirect_uri, challenge: 'short' })).status, 400)
  const access = await db.login()
  const save = (body: unknown) => db.call('/saved-jobs', body, access)
  for (const invalid of [null, [], { ...job, link: 'invalid' }, { ...job, link: 'http://example.test' },
    { ...job, link: job.link + '#private' }, { ...job, title: '' }]) {
    assert.equal((await save(invalid)).status, 400)
  }
  assert.equal((await save({ ...job, title: 'x'.repeat(8193) })).status, 413)
  assert.equal(db.lastBody, undefined)
  db.mode('missing')
  assert.equal((await save(job)).status, 502)
  db.mode('recorded')
  assert.deepEqual(await (await save(job)).json(), { id: 'saved' })
  const record = await db.call('/saved-jobs/' + userId + '/apply',
    { submitted: '2024-01-01T00:00:00Z', confirmed: true }, access)
  assert.deepEqual(await record.json(), { id: 42 })
})
