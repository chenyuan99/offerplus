import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { forms, application } from '../forms.mjs'
import { launch } from './toolbar.test.mjs'

// Rebuild the submitted 0.1.0 revision for the same synthetic API origin.
// Use the real candidate version and preserve the unpacked path as its ID.
export async function upgrade(candidate, args) {
  const dir = mkdtempSync(join(tmpdir(), 'upgrade-'))
  cpSync(resolve(process.env.LEGACY_DIRECTORY), dir, { recursive: true })
  const file = join(dir, 'manifest.json')
  const old = JSON.parse(readFileSync(file))
  assert.equal(old.version, '0.1.0')
  const context = await launch(dir, args)
  context.on('close', () => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }))
  try {
    const previous = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'))
    await previous.evaluate(() =>
      chrome.storage.session.set({
        session: {
          identity: 'legacy',
          access: 'synthetic',
          expires_at: new Date(Date.now() + 60000).toISOString(),
        },
      }),
    )

    cpSync(candidate, dir, { recursive: true })
    const manifest = JSON.parse(readFileSync(file))
    assert.deepEqual(old.host_permissions, manifest.host_permissions)
    delete manifest.key
    assert.equal(manifest.version, '0.2.1')
    writeFileSync(file, JSON.stringify(manifest))
    await previous.evaluate(() => {
      setTimeout(() => chrome.runtime.reload(), 0)
    })
    await new Promise((resolve) => setTimeout(resolve, 1300))
    const updated =
      context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 8000 }))
    assert.deepEqual(await updated.evaluate(() => chrome.storage.local.get(null)), { reconnect: true })
    assert.equal(previous.url(), updated.url())
    assert.equal(await updated.evaluate(() => chrome.runtime.getManifest().version), manifest.version)
    return context
  } catch (error) {
    await context.close()
    throw error
  }
}

export function registerUpgrade(runPanel) {
  test('A previous 0.1.0 user can reconnect once and retry safely', async () => {
    const settings = await runPanel()
    assert.deepEqual(settings, {}, 'Reconnect must remove the persistent upgrade notice')
  })
}

// Keep the actual application tab alive while reloading the same unpacked ID.
export function registerPendingUpgrade(runPanel, candidate) {
  test('0.2.0 pending answers cannot resume in 0.2.1', async (t) => {
    const directory = mkdtempSync(join(tmpdir(), 'pending-review-'))
    t.after(() => rmSync(directory, { recursive: true, force: true }))
    cpSync(resolve(process.env.REVIEW_DIRECTORY), directory, { recursive: true })
    const manifest = join(directory, 'manifest.json')
    const old = JSON.parse(readFileSync(manifest))
    assert.equal(old.version, '0.2.0')
    await runPanel({
      directory,
      url: forms.Workday.url,
      serve: (route, url) => url.href === forms.Workday.url
        ? route.fulfill({ contentType: 'text/html', body: application('Workday') })
        : route.abort(),
      async exercise({ worker, click, visible, evaluate, job, reloadExtension, session }) {
        const pick = async (name) => {
          await click('Review autofill')
          await visible('Profile JSON')
          await evaluate(`(() => {
            const input = document.querySelector('input[type=file]')
            const file = new DataTransfer()
            const firstName = ${JSON.stringify(name)}
            file.items.add(new File([JSON.stringify({ nameData: { firstName } })], firstName + '.json'))
            input.files = file.files
            input.dispatchEvent(new Event('change', { bubbles: true }))
          })()`)
          await visible(name + '.json')
          await visible('Fill selected (1)')
        }
        await worker.evaluate(() => { globalThis.grant = 'old-grant' })
        await pick('Pending')
        assert.equal(await worker.evaluate(() => chrome.runtime.getManifest().version), '0.2.0')
        assert.equal(await worker.evaluate(() => calls.length), 1)
        assert.equal(await job.locator('.person').inputValue(), '')
        cpSync(candidate, directory, { recursive: true })
        const update = JSON.parse(readFileSync(manifest))
        assert.deepEqual(update.host_permissions, old.host_permissions)
        delete update.key
        writeFileSync(manifest, JSON.stringify(update))
        const fresh = await reloadExtension()
        assert.equal(fresh.url(), worker.url())
        assert.equal(await fresh.evaluate(() => chrome.runtime.getManifest().version), '0.2.1')
        await visible('Connect OfferPlus')
        assert.deepEqual(await fresh.evaluate(() => chrome.storage.session.get(null)), {})
        assert.doesNotMatch(await evaluate('document.body.innerText'), /Pending|Fill selected|Proposed answers/)
        await session('fresh')
        await visible('Review autofill')
        assert.deepEqual(await fresh.evaluate(() => calls), [])
        assert.equal(await job.locator('.person').inputValue(), '')
        await fresh.evaluate(() => { globalThis.grant = 'new-grant' })
        await pick('Fresh')
        await click('Fill selected (1)')
        await visible('Autofill results')
        assert.equal(await job.locator('.person').inputValue(), 'Fresh')
        assert.ok(await fresh.evaluate(() => calls.every((call) => call.path.endsWith('/auth/extension/panel'))))
      },
    })
  })
}
