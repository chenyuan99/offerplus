import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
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
    assert.equal(manifest.version, '0.2.0')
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
