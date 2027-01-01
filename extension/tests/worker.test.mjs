import test from 'node:test'
import assert from 'node:assert/strict'
import { startWorker, validateCallback } from '../src/worker.ts'
import { canOfferPrior, samePosting } from '../src/usePanel.ts'
const redirect = 'https://' + 'a'.repeat(32) + '.chromiumapp.org/offerplus'
test('redirect and state validation', () => {
  assert.equal(validateCallback(redirect + '?state=s&code=x', redirect, 's'), 'x')
  for (const result of [
    redirect + '?state=t&code=x',
    redirect + '?state=s&error=denied',
    'https://other.test/?state=s&code=x',
  ]) {
    assert.throws(() => validateCallback(result, redirect, 's'))
  }
})
const panel = { id: 'abc', url: 'chrome-extension://abc/sidepanel.html' }
const job = { company: 'Example', title: 'Dev', link: 'https://example.test/job', platform: 'Other' }
function setup() {
  let listener,
    documentId = 'first',
    calls = 0
  const session = { access: 'test', expires_at: new Date(Date.now() + 50000).toISOString() }
  globalThis.chrome = {
    action:{onClicked:{addListener(){}}},
    runtime: {
      onInstalled:{addListener(){}},
      id: panel.id,
      getURL: (path) => 'chrome-extension://abc/' + path,
      getManifest: () => ({ host_permissions: ['https://example.test/*'] }),
      onMessage: {
        addListener(fn) {
          listener = fn
        },
      },
    },
    tabs: { query: async () => [{ id: 1 }] },
    storage: { local:{remove:async()=>{}},session: { get: async () => ({ session }) } },
    scripting: {
      executeScript: async () => {
        calls++
        return [{ documentId, result: job }]
      },
    },
  }
  startWorker()
  return {
    get calls() {
      return calls
    },
    change() {
      documentId = 'second'
    },
    reject: (msg, from) => listener(msg, from, () => assert.fail()),
    send: (msg, sender = panel) => new Promise((resolve) => listener(msg, sender, resolve)),
  }
}
//= openspec/changes/add-chrome-extension/specs/chrome-extension/spec.md#requirement-user-initiated-capture
//# The extension SHALL read the active listing only on user invocation and accept record changes only from trusted extension UI.
test('passive tabs, page senders and stale captures never write', async () => {
  const worker = setup()
  assert.equal(worker.calls, 0)
  assert.equal(worker.reject({ type: 'save', key: 'key', job }, { ...panel, url: job.link }), false)
  assert.equal(worker.reject({ type: 'save', key: 'key' }, panel), false)
  assert.equal(worker.calls, 0)
  const { key } = (await worker.send({ type: 'capture' })).value
  startWorker()
  assert.equal((await worker.send({ type: 'capture' })).value.key, key)
  worker.change()
  assert.match((await worker.send({ type: 'save', job, key })).error, /changed/)
})
//= openspec/changes/add-chrome-extension/specs/chrome-extension/spec.md#requirement-data-minimization-and-recovery
//# The extension SHALL restrict outbound data to required fields and show success only after server confirmation.
test('only job metadata leaves Chrome and a lost acknowledgement remains unconfirmed', async () => {
  const worker = setup()
  const { key } = (await worker.send({ type: 'capture' })).value
  let sent
  globalThis.fetch = async (_, init) => {
    sent = JSON.parse(init.body)
    throw new TypeError('offline')
  }
  const result = await worker.send({ type: 'save', job: { ...job, description: 'private' }, key })
  assert.deepEqual(sent, job)
  assert.match(result.error, /unconfirmed/)
  globalThis.fetch = async () => {
    worker.change()
    return Response.json({ id: 'stale' })
  }
  assert.match((await worker.send({ type: 'check', job, key })).error, /changed/)
})

test('recording uses reviewed corrections and requires the matching bookmark', async () => {
  const worker = setup()
  const { key } = (await worker.send({ type: 'capture' })).value
  const id = '11111111-1111-1111-1111-111111111111'
  const corrected = { ...job, company: 'Reviewed Co', title: 'Platform Engineer' }
  const msg = { type: 'record', key, job: corrected, id, submitted: '2026-01-01T00:00:00Z', confirmed: true }
  const calls = []
  globalThis.fetch = async (url, opts) => {
    calls.push([url, opts.body && JSON.parse(opts.body)])
    if (url.endsWith('/apply')) return Response.json({ id: 9 })
    assert.equal(opts.method, 'GET')
    return Response.json([{ id, job_url: corrected.link, job_title: corrected.title, company_name: corrected.company }])
  }
  assert.equal(worker.reject({ ...msg, confirmed: false }, panel), false)
  assert.equal(calls.length, 0)
  assert.equal((await worker.send(msg)).value.id, 9)
  assert.equal(calls[0][1], undefined)
  assert.equal(calls[1][1].submitted, msg.submitted)
  assert.match((await worker.send({ ...msg, id: id.replace('1', '2') })).error, /Bookmark mismatch/)
  assert.equal(calls.length, 3)
})

test('changing accounts while reading drops the previous response', async () => {
  const worker = setup()
  const { key } = (await worker.send({ type: 'capture' })).value
  globalThis.fetch = async () => {
    chrome.storage.session.get = async () => ({ session: { access: 'different' } })
    return Response.json({ history: { application_id: 42 } })
  }
  const result = await worker.send({ type: 'check', key, job })
  assert.match(result.error, /Account changed/)
  assert.equal(result.value, undefined)
})

test('offline preview rejects Connect before opening a consent window', async () => {
  const worker = setup()
  chrome.runtime.getManifest = () => ({ host_permissions: ['https://preview.invalid/*'] })
  let opened = false
  chrome.identity = { launchWebAuthFlow: () => { opened = true } }
  const result = await worker.send({ type: 'connect' })
  assert.match(result.error, /Offline preview/)
  assert.equal(opened, false)
})

test('connected build binds consent to the PKCE exchange and stores only a valid session', async () => {
  const worker = setup()
  const expires_at = new Date(Date.now() + 3600000).toISOString()
  const access = 'ext_' + 'b'.repeat(64)
  let stored, challenge, response = {}
  chrome.storage.session.set = async (value) => { stored = value }
  chrome.identity = {
    getRedirectURL: (path) => {
      assert.equal(path, 'offerplus')
      return redirect
    },
    launchWebAuthFlow: async ({url, interactive}) => {
      assert.equal(interactive, true)
      const consent = new URL(url)
      assert.equal(consent.origin + consent.pathname, 'https://www.offerplus.io/extension/connect')
      const params = consent.searchParams
      assert.equal(params.get('redirect_uri'), redirect)
      assert.match(params.get('state'), /^[a-f0-9]{64}$/)
      challenge = params.get('challenge')
      return redirect + '?code=fixture&state=' + params.get('state')
    },
  }
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://example.test/functions/v1/agent-api/auth/extension/exchange')
    const {code, verifier, redirect_uri} = JSON.parse(options.body)
    assert.equal(code, 'fixture')
    assert.equal(redirect_uri, redirect)
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
    assert.equal(Buffer.from(digest).toString('base64url'), challenge)
    return Response.json(response)
  }
  assert.match((await worker.send({type: 'connect'})).error, /valid session/)
  assert.equal(stored, undefined)
  for (const expiry of ['invalid', new Date(0).toISOString()]) {
    response = { access, expires_at: expiry }
    assert.match((await worker.send({type: 'connect'})).error, /valid session/)
    assert.equal(stored, undefined)
  }
  response = { access, expires_at, extra: 'ignored' }
  assert.equal((await worker.send({type: 'connect'})).error, undefined)
  assert.match(stored.session.identity,/^[a-f0-9-]{36}$/)
  const { identity, connection } = stored.session
  assert.match(connection, /^[a-f0-9-]{36}$/)
  assert.notEqual(connection, identity)
  assert.deepEqual(stored, { session: { identity, connection, access, expires_at } })
  assert.equal((await worker.send({ type: 'connect' })).error, undefined)
  assert.notEqual(stored.session.connection, connection)
})

test('denied consent never calls the API or changes an existing session', async () => {
  const worker = setup()
  const before = await chrome.storage.session.get('session')
  let exchanged = false
  globalThis.fetch = async () => { exchanged = true }
  chrome.identity = {
    getRedirectURL: () => redirect,
    launchWebAuthFlow: async ({ url }) => {
      const state = new URL(url).searchParams.get('state')
      return redirect + '?state=' + state + '&error=denied'
    },
  }
  assert.match((await worker.send({ type: 'connect' })).error, /cancelled/)
  assert.equal(exchanged, false)
  assert.deepEqual(await chrome.storage.session.get('session'), before)
})

//= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-external-access
//# Referral data SHALL stay out of extension, MCP, AI and automatic messaging flows.
test('even the trusted panel cannot request private referrals', () => {
  const worker = setup()
  for (const type of ['referrals', 'list_referral_contacts', 'referral_count']) {
    assert.equal(worker.reject({ type, company: 'Example Robotics' }, panel), false)
  }
  assert.equal(worker.calls, 0)
})

test('review stays local and only explicit approval transfers the description', async () => {
  const worker = setup()
  const { key } = (await worker.send({ type:'capture' })).value
  const sent = []
  globalThis.fetch = async (url, options) => {
    sent.push(JSON.parse(options.body))
    return Response.json({ applicationId:42 })
  }
  await worker.send({ type:'review', key, job })
  assert.equal(sent.length,0)
  const message={ type:'tailor',key,job,reviewed:'Synthetic SQL',expected:{application_id:42} }
  assert.equal(worker.reject(message,panel),false)
  await worker.send({ ...message, confirmed:true })
  assert.deepEqual(sent,[{ ...job, reviewed:message.reviewed, expected:message.expected, confirmed:true }])
  worker.change()
  assert.match((await worker.send({ ...message, confirmed:true })).error,/changed/)
  assert.equal(sent.length,1)
})


test('carry corrections only into a matching application step in the same tab and connection', () => {
  const listing = { ...job, externalId: 'R123' }
  const start = { listing, tabId: 1, windowId: 2, connection: 'A', documentId: 'listing' }
  const step = { ...start, documentId: 'apply', listing: { ...listing, title: '', company: '' } }
  assert.equal(samePosting(start, step), true)
  assert.equal(samePosting(start, { ...step, documentId: start.documentId }), false)
  for (const changed of [{ tabId: 2 }, { windowId: 3 }, { connection: 'B' }])
    assert.equal(samePosting(start, { ...step, ...changed }), false)
  for (const changed of [{ externalId: 'R124' }, { externalId: '' }, { title: 'Manager' },
    { company: 'Other' }, { link: 'https://example.test/other' }])
    assert.equal(samePosting(start, { ...step, listing: { ...listing, ...changed } }), false)
})
test('only an approved panel transfer with a checked destination uses the guarded route', async () => {
  const worker = setup()
  const { key } = (await worker.send({ type: 'capture' }, panel)).value
  const msg = { type: 'tailor', key, job, reviewed: 'Reviewed', confirmed: true }
  assert.equal(worker.reject(msg, panel), false)
  const expected = { saved_id: null, application_id: null, possible_id: null }
  const reviewed = { ...msg, expected }
  assert.equal(worker.reject({ ...reviewed, confirmed: false }, panel), false)
  assert.equal(worker.reject(reviewed, { ...panel, frameId: 3 }), false)
  assert.equal(worker.reject(reviewed, { ...panel, url: panel.url + '?job=123' }), false)
  let writes = 0
  globalThis.fetch = async (url, options) => {
    writes++
    assert.match(url, /\/saved-jobs\/tailor-reviewed$/)
    assert.deepEqual(JSON.parse(options.body), { ...job, reviewed: 'Reviewed', confirmed: true, expected })
    return new Response('', { status: 409 })
  }
  assert.match((await worker.send(reviewed, panel)).error, /multiple applications/)
  chrome.tabs.query = async () => [{id: 2}]
  const count = worker.calls
  assert.match((await worker.send(reviewed, panel)).error, /tab changed/)
  assert.equal(worker.calls, count)
  assert.equal(writes, 1)
})

test('losing temporary tab access gives recovery instructions and no page URL', async () => {
  const worker = setup()
  chrome.scripting.executeScript = async () => { throw new Error('Cannot access https://example.test/private') }
  const reply = await worker.send({ type: 'capture' }, panel)
  assert.match(reply.error, /toolbar/)
  assert.doesNotMatch(reply.error, /private/)
})

test('canOfferPrior blocks cross-origin, cross-platform and mismatched-requisition waiting captures', () => {
  const workdayListing = {
    title: 'Designer',
    company: 'Example',
    link: 'https://site-a.wd1.myworkdayjobs.com/en-US/Careers/job/NY/Designer_R123',
    platform: 'Workday',
    externalId: 'R123',
    sponsorship: 'Not stated',
  }
  const sameSiteEmptyReq = {
    ...workdayListing,
    formRequisition: 'R123',
    title: '',
    company: '',
    externalId: '',
    sponsorship: '',
    waiting: true,
  }
  const sameSiteSameReq = { ...sameSiteEmptyReq, externalId: 'R123' }
  const sameSiteOtherReq = { ...sameSiteEmptyReq, externalId: 'R456' }
  const otherOriginEmptyReq = {
    ...sameSiteEmptyReq,
    link: 'https://site-b.wd1.myworkdayjobs.com/en-US/Careers/job/NY/Designer_R123',
  }
  const otherPlatformEmptyReq = { ...sameSiteEmptyReq, platform: 'LinkedIn' }
  const blankPlatformEmptyReq = { ...sameSiteEmptyReq, platform: '' }
  assert.equal(canOfferPrior(workdayListing, sameSiteEmptyReq), true)
  assert.equal(canOfferPrior(workdayListing, sameSiteSameReq), true)
  assert.equal(canOfferPrior(workdayListing, sameSiteOtherReq), false)
  assert.equal(canOfferPrior(workdayListing, otherOriginEmptyReq), false)
  assert.equal(canOfferPrior(workdayListing, otherPlatformEmptyReq), false)
  assert.equal(canOfferPrior(workdayListing, blankPlatformEmptyReq), false)
  assert.equal(canOfferPrior(workdayListing, { ...sameSiteEmptyReq, formRequisition: undefined }), false)
  assert.equal(canOfferPrior(workdayListing, { ...sameSiteEmptyReq, formRequisition: 'R456' }), false)
  assert.equal(canOfferPrior(workdayListing, {
    ...sameSiteEmptyReq, link: workdayListing.link.replace('/Careers/', '/Other/'),
  }), false)
})

test('capture probes applicationForm and reports applyPage on Workday apply steps', async () => {
  const worker = setup()
  const workdayJob = {
    title: 'Designer',
    company: 'Example',
    link: 'https://example.wd1.myworkdayjobs.com/en-US/Careers/job/NY/Designer_R123',
    platform: 'Workday',
    externalId: 'R123',
    sponsorship: 'Not stated',
  }
  let step = 0
  chrome.scripting.executeScript = async (details) => {
    step++
    if (details.files) return [{ documentId: 'doc-1', result: workdayJob }]
    if (details.args?.[0]?.probe) return [{ documentId: 'doc-1', result: null }]
    return [{ documentId: 'doc-1', result: true }]
  }
  const reply = await worker.send({ type: 'capture' }, panel)
  assert.equal(reply.value.form, false)
  assert.equal(reply.value.applyPage, true)
  assert.equal(step, 3)

  // Waiting Workday apply step with a recognized form still probes applicationForm so Use this job can unlock Autofill
  step = 0
  let probedWaiting = false
  chrome.scripting.executeScript = async (details) => {
    step++
    if (details.files)
      return [
        {
          documentId: 'doc-2',
          result: {
            ...workdayJob, title: '', company: '', sponsorship: '', waiting: true,
            externalId: '', formRequisition: 'R123',
          },
        },
      ]
    if (details.args?.[0]?.probe) {
      probedWaiting = true
      return [{ documentId: 'doc-2', result: true }]
    }
    return [{ documentId: 'doc-2', result: false }]
  }
  const waitingReply = await worker.send({ type: 'capture' }, panel)
  assert.equal(probedWaiting, true)
  assert.equal(waitingReply.value.form, true)
  assert.equal(waitingReply.value.applyPage, false)
  assert.equal(waitingReply.value.listing.externalId, '')
  assert.equal(step, 2)
})

//= openspec/changes/harden-chrome-autofill/specs/chrome-application-context/spec.md#requirement-session-deadline
//# The extension SHALL refuse authenticated requests and results at or after session expiry.
for (const type of ['check', 'save', 'panelGrant']) {
  test(type + ' blocks dispatch at the deadline during request preparation', async (t) => {
    const worker = setup()
    const { session } = await chrome.storage.session.get('session')
    session.identity = 'same'
    const { key, connection } = (await worker.send({ type: 'capture' })).value
    let calls = 0
    globalThis.fetch = async () => {
      calls++
      return Response.json({ history: { saved_id: null } })
    }
    const original = AbortSignal.timeout
    t.mock.method(AbortSignal, 'timeout', (ms) => {
      if (type !== 'save' || calls === 1)
        t.mock.method(Date, 'now', () => Date.parse(session.expires_at))
      return original(ms)
    })
    const result = await worker.send({ type, job, key, connection })
    assert.equal(calls, type === 'save' ? 1 : 0)
    assert.match(result.error, /expired/)
  })
}

test('rejects a grant that expires while decoding the response', async (t) => {
  const worker = setup()
  const { session } = await chrome.storage.session.get('session')
  session.identity = 'first'
  const { connection } = (await worker.send({ type: 'capture' })).value
  globalThis.fetch = async () => ({
    ok: true, status: 200, async json() {
      t.mock.method(Date, 'now', () => Date.parse(session.expires_at))
      return { grantId: 'stale' }
    },
  })
  const reply = await worker.send({ type: 'panelGrant', connection })
  assert.match(reply.error, /expired/)
  assert.equal(reply.value, undefined)
})
