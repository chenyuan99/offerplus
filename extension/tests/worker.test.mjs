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
