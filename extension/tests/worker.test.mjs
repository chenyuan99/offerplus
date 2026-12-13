import test from 'node:test'
import assert from 'node:assert/strict'
import { startWorker, validateCallback } from '../src/worker.ts'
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
const popup = { id: 'abc', url: 'chrome-extension://abc/popup.html' }
const job = { company: 'Example', title: 'Dev', link: 'https://example.test/job', platform: 'Other' }
function setup() {
  let listener,
    documentId = 'first',
    calls = 0
  const session = { access: 'test', expires_at: new Date(Date.now() + 50000).toISOString() }
  globalThis.chrome = {
    runtime: {
      id: popup.id,
      getURL: (path) => 'chrome-extension://abc/' + path,
      getManifest: () => ({ host_permissions: ['https://example.test/*'] }),
      onMessage: {
        addListener(fn) {
          listener = fn
        },
      },
    },
    tabs: { query: async () => [{ id: 1 }] },
    storage: { session: { get: async () => ({ session }) } },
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
    send: (msg) => new Promise((resolve) => listener(msg, popup, resolve)),
  }
}
//= openspec/changes/add-chrome-extension/specs/chrome-extension/spec.md#requirement-user-initiated-capture
//# The extension SHALL read the active listing only on user invocation and accept record changes only from trusted extension UI.
test('passive tabs, page senders and stale captures never write', async () => {
  const worker = setup()
  assert.equal(worker.calls, 0)
  assert.equal(worker.reject({ type: 'save', key: 'key', job }, { ...popup, url: job.link }), false)
  assert.equal(worker.reject({ type: 'save', key: 'key' }, popup), false)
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
    calls.push([url, JSON.parse(opts.body)])
    return Response.json({ id: url.endsWith('/apply') ? 9 : id })
  }
  assert.equal(worker.reject({ ...msg, confirmed: false }, popup), false)
  assert.equal(calls.length, 0)
  assert.equal((await worker.send(msg)).value.id, 9)
  assert.deepEqual(calls[0][1], corrected)
  assert.equal(calls[1][1].submitted, msg.submitted)
  assert.match((await worker.send({ ...msg, id: id.replace('1', '2') })).error, /changed/)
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
