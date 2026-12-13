import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'

const dir = process.argv.includes('--packaged') ? resolve('.output/tested') : resolve('.output/chrome-mv3')
const manifest = JSON.parse(readFileSync(dir + '/manifest.json', 'utf8'))
assert.equal(manifest.manifest_version, 3)
assert.deepEqual(manifest.permissions.sort(), ['activeTab', 'identity', 'scripting', 'storage'])
assert.deepEqual(manifest.host_permissions, [
  (process.env.OFFERPLUS_API_ORIGIN || 'https://preview.invalid') + '/*',
])
assert.ok(!manifest.content_scripts?.length)
const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: true,
  args: ['--disable-extensions-except=' + dir, '--load-extension=' + dir],
})
try {
  const worker =
    context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 15000 }))
  const popup = await context.newPage()
  const url = new URL(worker.url()).origin
  const base = url === 'null' ? 'chrome-extension://' + new URL(worker.url()).hostname : url
  const errors = []
  popup.on('pageerror', (e) => errors.push(e.message))
  await popup.goto(base + '/popup.html')
  await popup.getByRole('link', { name: /Saved jobs/ }).waitFor({ timeout: 8000 })
  const job = await context.newPage()
  await job.route('https://preview.invalid/**', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<script type="application/ld+json">{"@type":"JobPosting","title":"Engineer","hiringOrganization":{"name":"Example"}}</script>',
    }),
  )
  await job.goto('https://preview.invalid/jobs/1')
  // The fixture uses only the preview API origin already granted to the tested manifest.
  const result = await popup.evaluate(() => chrome.runtime.sendMessage({ type: 'capture' }))
  assert.equal(result.value?.listing.title, 'Engineer', JSON.stringify(result))
  assert.equal(result.value?.listing.company, 'Example')
  // Run the packaged script on a synthetic split view, without adding LinkedIn host permissions.
  const capture = readFileSync(dir + '/capture.js', 'utf8')
  const results = 'https://www.linkedin.com/jobs/search-results/?currentJobId='
  await job.route('https://www.linkedin.com/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<title>Engineer (Full Stack) | Example | LinkedIn</title><h1>Backend jobs</h1>',
    }),
  )
  await job.goto(results + '123')
  const first = await job.evaluate(capture)
  assert.equal(first.title, 'Engineer (Full Stack)')
  assert.equal(first.company, 'Example')
  await job.evaluate((url) => history.pushState({}, '', url), results + '456')
  const loading = await job.evaluate(capture)
  assert.equal(loading.title, '')
  assert.equal(loading.company, '')
  await job.evaluate(() => { document.title = 'Designer | Another employer | LinkedIn' })
  const second = await job.evaluate(capture)
  assert.equal(second.title, 'Designer')
  assert.equal(second.company, 'Another employer')
  assert.equal(second.link, 'https://www.linkedin.com/jobs/view/456')
  assert.deepEqual(errors, [])
} finally {
  await context.close()
}
