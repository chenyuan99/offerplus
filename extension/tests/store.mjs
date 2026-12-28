// Offline verification of the extracted store ZIP. All account replies are synthetic.
import assert from 'node:assert/strict'
import { readFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { fixtures } from './listings.mjs'

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const name = `offerplus-chrome-${version}-chrome.zip`
const zip = resolve('.output/store', name)
const sha = createHash('sha256').update(readFileSync(zip)).digest('hex')
assert.equal(readFileSync('.output/store/SHA256SUMS', 'utf8').trim(), sha + '  ' + name)
console.log('Testing archive', sha)
const dir = mkdtempSync(resolve('.output/store/test-'))
execFileSync('/usr/bin/unzip', ['-q', zip, '-d', dir])
const dest = resolve('.output/gallery')
mkdirSync(dest, { recursive: true })
const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  args: ['--disable-extensions-except=' + dir, '--load-extension=' + dir],
  viewport: { width: 380, height: 960 },
  deviceScaleFactor: 2,
  reducedMotion: 'reduce',
})
context.setDefaultTimeout(6000)
try {
  await context.route(/^https?:/, route => route.abort())
  const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker')
  const browser = context.browser()
  console.log('Chromium', browser?.version() ?? await worker.evaluate(() => navigator.userAgent))
  const job = await context.newPage()
  const capture = ['capture.js', 'preview.js'].map(file => readFileSync(dir + '/' + file, 'utf8')).join('\n')
  for (const [platform, url, body] of fixtures) {
    await job.route(url, route => route.fulfill({ contentType: 'text/html', body }))
    await job.goto(url)
    const listing = await job.evaluate(capture)
    assert.deepEqual([listing.platform, listing.title, listing.company, listing.externalId],
      [platform, 'Dev', 'Example', '123'])
    assert.doesNotMatch(listing.link, /utm_|gh_src|trk=|\/apply/)
    console.log('Packaged capture OK', platform)
  }

  const panel = await context.newPage()
  const errors = []
  panel.on('pageerror', error => errors.push(error.message))
  // Intercept a synthetic page on the one allowed origin to exercise the actual worker.
  // No new host grants or external network requests are needed.
  const url = new URL('sidepanel.html', worker.url()).href
  const [host] = JSON.parse(readFileSync(dir + '/manifest.json', 'utf8')).host_permissions
  const fixture = new URL('/offerplus-fixture/123', host).href
  await job.route(fixture, route => route.fulfill({ contentType: 'text/html', body: fixtures.at(-1)[2] }))
  await job.goto(fixture)
  await panel.goto(url)
  await job.bringToFront()
  const captureResult = await panel.evaluate(() => chrome.runtime.sendMessage({ type: 'capture' }))
  assert.equal(captureResult.value?.listing.title, 'Dev')
  assert.equal(captureResult.value.connected, false)
  await panel.reload()
  await panel.getByRole('button', { name: 'Connect OfferPlus' }).waitFor()
  console.log('Packaged worker OK: signed-out preview and connect prompt')
  await panel.addInitScript(() => {
    const listing = {
      title: 'Product Designer', company: 'Juniper Studio', platform: 'Greenhouse',
      link: 'https://job-boards.greenhouse.io/juniperstudio/jobs/8521',
      sponsorship: 'Not stated', externalId: '8521',
    }
    let checks = 0
    let saves = 0
    let saved_id
    window.records = 0
    chrome.runtime.sendMessage = async message => {
      switch (message.type) {
        case 'capture': return { value: { listing, key: 'test', connected: true } }
        case 'save':
          if (++saves === 1) return { error: 'Save unconfirmed. Retry.' }
          saved_id = '00000000-0000-4000-8000-000000000001'
          return { value: { id: saved_id } }
        case 'check': {
          const duplicate = ++checks === 1
          const history = duplicate ? { application_id: 42 } : { saved_id }
          const cooldown = { state: duplicate ? 'active' : 'cleared' }
          const filings = { employer: listing.company, filings: 12, first_date: '2022-03-02', last_date: '2025-06-11' }
          return { value: { history, cooldown, filings } }
        }
        case 'review':
          return { value: 'Design accessible tools for small teams. Work with researchers and engineers to prototype, test and ship new features.' }
        case 'record':
          if (!message.confirmed || !message.submitted || message.id !== saved_id) throw new Error('Invalid record')
          window.records++
          return { value: { id: 43 } }
        default: throw new Error('Unexpected action ' + message.type)
      }
    }
  })
  await panel.reload()
  const click = name => panel.getByRole('button', { name, exact: true }).click()
  async function screenshot(name) {
    await panel.mouse.move(0, 0)
    await panel.locator('main').screenshot({ path: dest + '/' + name + '.png', animations: 'disabled' })
  }
  await panel.getByRole('button', { name: 'Save job' }).waitFor()
  await screenshot('review')
  await click('Check job')
  await panel.getByText('Already applied',{exact:true}).waitFor()
  await screenshot('history')
  await panel.locator('summary').click()
  await panel.getByLabel('Job title').fill('Senior Product Designer')
  await click('Confirm this job')
  await click('Save job')
  await panel.getByText('Save unconfirmed. Retry.').last().waitFor()
  assert.equal(await panel.getByText('Saved ✓').count(), 0)
  await click('Save job')
  await panel.getByText('Saved ✓').waitFor()
  await screenshot('saved')
  await click('Check job')
  await panel.getByRole('tab',{name:'Résumé'}).click()
  await click('Tailor in ResumeGPT')
  await panel.getByLabel('Review description').waitFor()
  await screenshot('description')
  await click('Cancel transfer')
  await panel.getByRole('tab',{name:'Job'}).click()
  await click('Refresh checks')
  await click('Mark as applied')
  await screenshot('confirm')
  await click('Cancel')
  assert.equal(await panel.evaluate(() => window.records), 0)
  await click('Mark as applied')
  await click('Confirm I applied')
  await panel.getByText('Already applied',{exact:true}).waitFor()
  assert.equal(await panel.evaluate(() => window.records), 1)
  assert.deepEqual(errors, [])
  console.log('Panel OK: review, history, edit, failure and retry, transfer cancellation, date confirmation')
} finally {
  await context.close()
  rmSync(dir, { recursive: true, force: true })
}
