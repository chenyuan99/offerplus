import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { Resvg } from '@resvg/resvg-js'
import { chromium } from 'playwright'

const unpacked = process.argv.includes('--packaged') ? '.output/tested' : '.output/chrome-mv3'
const dir = resolve(process.env.PILOT_DIRECTORY || unpacked)
const manifest = JSON.parse(readFileSync(dir + '/manifest.json', 'utf8'))
assert.equal(manifest.manifest_version, 3)
assert.equal(manifest.version, '0.2.1')
assert.equal(manifest.version, JSON.parse(readFileSync('package.json', 'utf8')).version)
assert.deepEqual(manifest.permissions.sort(), ['activeTab', 'identity', 'scripting', 'sidePanel', 'storage'])
assert.deepEqual(manifest.externally_connectable, { matches: [(process.env.OFFERPLUS_WEB_ORIGIN || 'https://www.offerplus.io') + '/*'] })
assert.equal(manifest.side_panel.default_path, 'sidepanel.html')
assert.deepEqual(manifest.host_permissions, [
  (process.env.OFFERPLUS_API_ORIGIN || 'https://preview.invalid') + '/*',
])
assert.ok(!manifest.content_scripts?.length)

//= openspec/changes/brand-chrome-icon/specs/chrome-extension/spec.md#requirement-extension-icons
//# OfferPlus SHALL package local Owl’ffer PNGs for both the Chrome toolbar and extension identity without changing requested permissions.
assert.equal(manifest.action.default_popup, undefined)
assert.equal(existsSync(dir+'/popup.html'),false)
assert.equal(manifest.optional_host_permissions,undefined)
assert.equal(manifest.optional_permissions,undefined)
assert.deepEqual(manifest.action.default_icon, manifest.icons)
const sizes = [16, 20, 24, 32, 48, 128]
assert.deepEqual(Object.keys(manifest.icons).map(Number), sizes)
const svg = readFileSync(new URL('../../frontend/public/icons/owlffer.svg', import.meta.url))
for (const size of sizes) {
  const path = `icons/owlffer-${size}.png`
  assert.equal(manifest.icons[size], path)
  const expected = new Resvg(svg, { fitTo: { mode: 'width', value: size === 128 ? 96 : size } }).render()
  const png = readFileSync(resolve(dir, path))
  if (size !== 128) {
    assert.deepEqual(png, expected.asPng(), path)
    continue
  }
  const canvas = new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128">
    <image width="128" height="128" href="data:image/png;base64,${png.toString('base64')}"/></svg>`).render()
  assert.equal(png.readUInt32BE(16), 128)
  assert.equal(png.readUInt32BE(20), 128)
  const pixels = canvas.pixels
  const reference = expected.pixels
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const inside = x >= 16 && x < 112 && y >= 16 && y < 112
    const alpha = inside ? reference[((y - 16) * 96 + x - 16) * 4 + 3] : 0
    assert.equal(pixels[(y * 128 + x) * 4 + 3], alpha, path)
  }
}

const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: true,
  args: ['--disable-extensions-except=' + dir, '--load-extension=' + dir],
})
try {
  const worker =
    context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 15000 }))
  if (process.env.PILOT_CALLBACK) {
    const actual = await worker.evaluate(() => chrome.identity.getRedirectURL('offerplus'))
    assert.equal(actual, process.env.PILOT_CALLBACK)
  }
  const panel = await context.newPage()
  const url = new URL(worker.url()).origin
  const base = url === 'null' ? 'chrome-extension://' + new URL(worker.url()).hostname : url
  const errors = []
  panel.on('pageerror', (e) => errors.push(e.message))
  await panel.goto(base + '/sidepanel.html')
  const offline = manifest.host_permissions[0] === 'https://preview.invalid/*'
  await panel.getByRole('tab',{name:'Job'}).waitFor()
  const job = await context.newPage()
  const fixture = manifest.host_permissions[0].slice(0, -1)
  assert.ok(['https://preview.invalid/', 'https://pilot.test/'].includes(fixture))
  await job.route(fixture + '**', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<script type="application/ld+json">{"@type":"JobPosting","title":"Engineer","hiringOrganization":{"name":"Example"}}</script>',
    }),
  )
  await job.goto(fixture + 'jobs/1')
  // The fixture uses only the preview API origin already granted to the tested manifest.
  const result = await panel.evaluate(() => chrome.runtime.sendMessage({ type: 'capture' }))
  assert.equal(result.value?.listing.title, 'Engineer', JSON.stringify(result))
  assert.equal(result.value?.listing.company, 'Example')
  await panel.reload()
  await panel.getByRole('heading', { name: 'Engineer' }).waitFor({ timeout: 8000 })
  assert.equal(await panel.getByRole('button', { name: 'Connect OfferPlus' }).count(), offline ? 0 : 1)
  // Run the packaged script against synthetic listings without adding host permissions.
  const reader = readFileSync(dir + '/capture.js', 'utf8')
  const capture = reader + '\n' + readFileSync(dir + '/preview.js', 'utf8')
  const review = reader + '\n' + readFileSync(dir + '/review.js', 'utf8')
  const greenhouse = 'https://job-boards.greenhouse.io/example/jobs/123'
  await job.route(greenhouse, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<title>Job Application for Software Engineer  at Example</title><h1>Software Engineer</h1>',
    }),
  )
  await job.goto(greenhouse)
  assert.equal((await job.evaluate(capture)).company, 'Example')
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
  await job.setContent(`<div data-testid="lazy-column"><a href="/jobs/view/456/">Designer</a>
    <div><h2>About the job</h2></div><div><span>No visa sponsorship.</span></div>
    <p>Personalized suggestions</p></div>`)
  assert.equal((await job.evaluate(capture)).waiting, true)
  await job.evaluate(() => { document.title = 'Designer | Another employer | LinkedIn' })
  assert.equal((await job.evaluate(capture)).sponsorship, 'Denied')
  assert.equal(await job.evaluate(review), 'No visa sponsorship.')
  if (!offline) await verifySaveFeedback(panel)
  assert.deepEqual(errors, [])
} finally {
  await context.close()
}

//= openspec/changes/integrate-owlffer-companions/specs/companion-feedback/spec.md#requirement-panel-acknowledgement
//# The Chrome panel SHALL show the saved expression only after a confirmed save of the current listing and retain its text confirmation.
//= openspec/changes/integrate-owlffer-discovery/specs/discovery-feedback/spec.md#requirement-connection-feedback
//# The Chrome panel SHALL wink only after an explicit connection succeeds and a fresh capture confirms the session.
async function verifySaveFeedback(panel) {
  // Supply synthetic replies in the panel only. No account, storage or server is involved.
  await panel.addInitScript(() => {
    let attempts = 0
    let connected = false
    let connections = 0
    const listing = {
      title: 'Engineer', company: 'Example', link: 'https://example.test/jobs/1',
      platform: 'Other', externalId: '1', sponsorship: 'unknown',
    }
    chrome.runtime.sendMessage = async ({ type }) => {
      if (type === 'capture') return { value: { connected, key: 'fixture', listing } }
      if (type === 'connect') {
        if (++connections === 1) return { error: 'Connection denied.' }
        connected = true
        return { value: true }
      }
      if (type === 'check') {
        const history = { saved_id: 'previous' }
        return { value: { history, cooldown: { state: 'untracked' }, filings: { state: 'none' } } }
      }
      if (type === 'save') return { value: { id: ++attempts === 1 ? '' : 'new' } }
      throw new Error('Unexpected message: ' + type)
    }
  })
  await panel.reload()
  const calm = panel.locator('svg[data-owlffer="calm"]:not(.owl-motion)')
  const connect = panel.getByRole('button', { name: 'Connect OfferPlus' })
  await connect.click()
  await panel.getByText('Connection denied.').last().waitFor()
  assert.equal(await calm.count(), 1)
  await connect.click()
  await panel.getByText('OfferPlus connected.').waitFor()
  assert.equal(await panel.locator('svg[data-owlffer="wink"].owl-motion').count(), 1)
  const save = panel.getByRole('button', { name: 'Save job' })
  const saved = panel.getByText('Saved ✓')
  await panel.getByRole('button', { name: 'Check job' }).click()
  await saved.waitFor()
  assert.equal(await calm.count(), 1)

  await panel.locator('summary').click()
  await panel.getByLabel('Job title').fill('Engineer II')
  await panel.getByText('Confirm this job',{exact:true}).click()
  await save.click()
  await panel.getByText('Save unconfirmed. Retry.').last().waitFor()
  assert.equal(await calm.count(), 1)
  assert.equal(await saved.count(), 0)

  await save.click()
  await saved.waitFor()
  assert.equal(await panel.locator('svg[data-owlffer="saved"].owl-motion[aria-hidden="true"]').count(), 1)
  await panel.locator('summary').click()
  await panel.getByLabel('Employer').fill('Another Example')
  await calm.waitFor()
  assert.equal(await saved.count(), 0)
}
