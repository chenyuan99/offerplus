import { registerAutofill } from './autofill.test.mjs'
import { test } from 'node:test'
import { registerWorkspace, testWorkspace } from './workspace.test.mjs'
import { writeFileSync, mkdirSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { schema } from '../listings.mjs'

const dir = resolve(process.env.PILOT_DIRECTORY || '.output/tested')
if (process.argv.includes('--autofill')) registerAutofill(runPanel, dir)
else if (process.argv.includes('--workspace')) registerWorkspace(runPanel)
else test('Chrome popup and native side panel keep the active job and confirmation scoped', () => runPanel())

async function runPanel(fixture) {
  const extension = fixture?.directory ?? dir
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    viewport: null,
    args: [
      fixture?.exercise ? '--window-size=1300,3200' : '--window-size=1300,1450',
      ...(fixture?.args ?? ['--host-resolver-rules=MAP * ~NOTFOUND']),
      '--disable-extensions-except=' + extension,
      '--load-extension=' + extension,
    ],
  })
  context.setDefaultTimeout(5000)
  try {
    const worker = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'))
    const base = new URL('popup.html', worker.url()).href
    const host = await worker.evaluate(() => chrome.runtime.getManifest().host_permissions[0].slice(0, -1))
    assert.ok(['https://preview.invalid/', 'https://pilot.test/'].includes(host))
    await context.route(/^https?:/, (route) => {
      const url = new URL(route.request().url())
      if (fixture?.serve) return fixture.serve(route, url)
      if (fixture && url.origin === 'https://workspace.test') return route.continue()
      if (url.origin + '/' !== host) return route.abort()
      return route.fulfill({
        contentType: 'text/html',
        body:
          schema({
            title: 'Product designer',
            hiringOrganization: { name: 'Juniper Studio' },
            identifier: { value: url.pathname.slice(1) },
          }) + '<form><textarea>private sentinel</textarea></form>',
      })
    })
    const connected = host === 'https://pilot.test/'
    const session = (identity, duration = 60000) =>
      worker.evaluate(
        ({ identity, duration }) =>
          chrome.storage.session.set({
            session: {
              identity,
              expires_at: new Date(Date.now() + duration).toISOString(),
              access: 'fixture-' + identity,
            },
          }),
        { identity, duration },
      )
    if (connected) {
      await session('first')
      await worker.evaluate(() => {
        globalThis.calls = []
        globalThis.fetch = async (url, init) => {
          const path = new URL(url).pathname
          calls.push({ path, body: JSON.parse(init.body) })
          if (globalThis.hold)
            await new Promise((resolve) => {
              globalThis.resume = resolve
            })
          if (globalThis.failure) return new Response('', { status: globalThis.failure })
          const prior = globalThis.similar ? { possible_id: 8 } : {}
          if (path.endsWith('/jobs/check'))
            return Response.json({
              history: globalThis.application ? { application_id: 42 } : prior,
              cooldown: { state: 'untracked' },
              filings: { state: 'none' },
            })
          if (path.endsWith('/saved-jobs')) return Response.json({ id: '11111111-1111-4111-8111-111111111111' })
          if (path.endsWith('/auth/extension/panel')) return Response.json({ grantId: globalThis.grant })
          if (globalThis.application && path.endsWith('/tailor-reviewed'))
            return Response.json({ applicationId: 42 })
          if (path.endsWith('/tailor-reviewed'))
            return Response.json({ savedJobId: '11111111-1111-4111-8111-111111111111' })
          throw new Error('Unexpected request')
        }
      })
    }
    const popup = await context.newPage()
    const job = await context.newPage()
    await job.goto(fixture?.url ?? host + 'R123')
    await popup.goto(base)
    await job.bringToFront()
    await popup.reload()
    await popup.getByText('Open side panel').waitFor()
    await popup.evaluate(() => document.querySelector('button').click())
    // A native SIDE_PANEL is a separate Chromium target, absent from Playwright's tab list.
    const cdp = await context.newCDPSession(job)
    async function waitFor(read) {
      for (let i = 0; i < 80; i++) {
        const result = await read()
        if (result) return result
        await delay(75)
      }
      throw new Error('Timed out waiting for ' + read)
    }
    const panel = await waitFor(async () =>
      (await cdp.send('Target.getTargets')).targetInfos.find((t) => t.url.endsWith('/sidepanel.html')),
    )
    assert.ok(
      (await worker.evaluate(() => chrome.runtime.getContexts({}))).some((c) => c.contextType === 'SIDE_PANEL'),
    )
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: panel.targetId })
    let next = 0
    function command(method, params = {}) {
      const id = ++next
      return new Promise((resolve, reject) => {
        function received(event) {
          const message = JSON.parse(event.message)
          if (event.sessionId !== sessionId || message.id !== id) return
          cdp.off('Target.receivedMessageFromTarget', received)
          if (message.error) reject(new Error(message.error.message))
          else resolve(message.result)
        }
        cdp.on('Target.receivedMessageFromTarget', received)
        cdp
          .send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id, method, params }) })
          .catch(reject)
      })
    }
    async function evaluate(expression) {
      const response = await command('Runtime.evaluate', {
        expression,
        returnByValue: true,
        awaitPromise: true,
        userGesture: true,
      })
      if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception.description)
      return response.result.value
    }
    const output = resolve('.output/gallery')
    mkdirSync(output, { recursive: true })
    async function screenshot(name) {
      const clip = await evaluate(
        '({x:0,y:0,width:innerWidth,height:Math.ceil(document.querySelector("main").offsetHeight),scale:1})',
      )
      const { data } = await command('Page.captureScreenshot', { captureBeyondViewport: true, clip })
      writeFileSync(output + '/' + name + '.png', Buffer.from(data, 'base64'))
    }
    const text = () => evaluate('document.body?.innerText ?? ""')
    const visible = (label) =>
      waitFor(async () => (await text()).includes(label)).catch(async (e) => {
        throw new Error('Missing ' + label + ' in ' + (await text()), { cause: e })
      })
    const button = (label) =>
      '[...document.querySelectorAll("button")].find(b=>b.textContent.trim()===' + JSON.stringify(label) + ')'
    const click = async (label) => {
      await visible(label)
      assert.equal(await evaluate(button(label) + '.disabled'), false, label)
      await evaluate(button(label) + '.click()')
    }
    async function key(key, code) {
      for (const type of ['keyDown', 'keyUp'])
        await command('Input.dispatchKeyEvent', {
          type,
          key,
          code: key,
          windowsVirtualKeyCode: code,
          text: key === 'Enter' && type === 'keyDown' ? '\r' : '',
        })
    }
    async function focused(id) {
      await waitFor(() => evaluate('document.activeElement.id === ' + JSON.stringify(id)))
      assert.ok(await evaluate('document.activeElement.getBoundingClientRect().top < innerHeight'))
    }
    async function size(width, height) {
      await command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
      await waitFor(() => evaluate('innerWidth === ' + width))
      assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true)
    }
    if (fixture?.exercise)
      return await fixture.exercise({
        worker, job, popup, click, visible, evaluate, size, screenshot, session, waitFor, command,
      })
    //= openspec/changes/add-job-side-panel/specs/job-side-panel/spec.md#requirement-explicit-panel-access
    //# The extension SHALL offer an explicitly opened side panel with keyboard-accessible job checks and saving while retaining the toolbar popup.
    await visible('R123')
    assert.match(await text(), /Product designer[\s\S]*Juniper Studio/)
    for (const width of [400, 360, 320, 200, 180, 160]) await size(width, 540)
    await size(320, 540)
    await screenshot(connected ? 'panel-start' : 'panel-offline')
    if (!connected) {
      assert.match(await text(), /Offline preview/)
      assert.doesNotMatch(await text(), /Check job|Connect OfferPlus/)
    } else {
      await evaluate('document.querySelector("summary").focus()')
      await key('Tab', 9)
      assert.equal(await evaluate('document.activeElement.textContent.trim()'), 'Check job')
      assert.equal(await evaluate('document.activeElement.matches(":focus-visible")'), true)
      await key('Enter', 13)
      await visible('Refresh checks')
      await focused('job-checks')
      await click('Save job')
      await visible('Saved ✓')
      await focused('saved-state')
      await screenshot('panel-checked')
      await click('Mark as applied')
      await visible('Confirm I applied')
      await focused('submission-date')
      await key('Escape', 27)
      await focused('mark-applied')
      await click('Mark as applied')
      await click('Cancel')
      await focused('mark-applied')
      assert.equal(await worker.evaluate(() => calls.length), 2)
      await click('Tailor in ResumeGPT')
      await visible('Review description')
      assert.equal(await evaluate('document.querySelector("textarea").value'), '')
      await focused('approved-description')
      await command('Input.insertText', { text: 'Local text only' })
      await key('Escape', 27)
      await waitFor(() => evaluate('document.activeElement.textContent.trim()==="Tailor in ResumeGPT"'))
      assert.equal(await worker.evaluate(() => calls.length), 2)
      await click('Tailor in ResumeGPT')
      await visible('Review description')
      await command('Input.insertText', { text: 'Local text only' })
      await screenshot('panel-review')
    }
    //= openspec/changes/add-job-side-panel/specs/job-side-panel/spec.md#requirement-scoped-job-review
    //# The panel SHALL suspend stale job actions across tab, document or account changes until the user reviews the active job.
    const second = await context.newPage()
    await second.goto(host + 'R124')
    await visible('Review current tab')
    assert.doesNotMatch(await text(), /R124|Saved ✓|Approve and open/)
    await click('Review current tab')
    await visible('Confirm this job')
    await focused('changed-job')
    assert.match(await text(), /Requisition changed · R123 → R124/)
    assert.doesNotMatch(await text(), /Check job|Approve and open/)
    await command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] })
    await size(280, 820)
    await screenshot(connected ? 'panel-change' : 'offline-change')
    // Effective layout width of a 320px panel at 200% zoom.
    await size(160, 410)
    await size(280, 820)
    await click('Confirm this job')
    // A same-document SPA transition also revokes all approval state.
    await second.evaluate(() => {
      history.pushState(null, '', '/R125')
      const schema = document.querySelector('script[type="application/ld+json"]')
      schema.textContent = schema.textContent.replace('R124', 'R125')
    })
    await visible('Review current tab')
    assert.doesNotMatch(await text(), /R125|Check job/)
    await click('Review current tab')
    await visible('R125')
    await click('Confirm this job')
    if (connected) {
      await worker.evaluate(() => {
        globalThis.hold = true
      })
      await click('Check job')
      await waitFor(() => worker.evaluate(() => Boolean(globalThis.resume)))
      await job.bringToFront()
      await visible('Review current tab')
      await worker.evaluate(() => {
        globalThis.hold = false
        resume()
      })
      await click('Review current tab')
      await click('Confirm this job')
      assert.doesNotMatch(await text(), /Refresh checks|Saved ✓/)
      await worker.evaluate(() => {
        globalThis.similar = true
      })
      await click('Check job')
      await visible('Similar application found')
      assert.doesNotMatch(await text(), /Tailor in ResumeGPT/)
      await focused('similar-job')
      await screenshot('panel-similar')
      await click('Use this separate posting')
      await focused('resume-title')
      await click('Tailor in ResumeGPT')
      await visible('Review description')
      await session('second')
      await visible('Review current tab')
      assert.doesNotMatch(await text(), /Previous job|Approve and open|Similar role/)
      await session('expiring', 1300)
      await click('Review current tab')
      await visible('Check job')
      await visible('Session expired')
      await session('third')
      await click('Review current tab')
      await worker.evaluate(() => {
        globalThis.failure = 503
      })
      await click('Check job')
      await visible('Request not confirmed')
      await focused('review-error')
      await screenshot('panel-error')
      await worker.evaluate(() => {
        globalThis.failure = 401
      })
      await click('Check job')
      await visible('Review current tab')
      assert.deepEqual(await worker.evaluate(() => chrome.storage.session.get(null)), {})
      await session('last')
      await click('Review current tab')
      await worker.evaluate(() => {
        globalThis.failure = 0
        globalThis.similar = false
      })
      await worker.evaluate((active) => {
        globalThis.application = active
      }, Boolean(fixture))
      await click('Check job')
      await visible('Refresh checks')
      await click('Tailor in ResumeGPT')
      await visible('Review description')
      await command('Input.insertText', { text: 'Reviewed requirements' })
      if (fixture) {
        fixture.description = await evaluate('document.querySelector("textarea").value')
        assert.equal(fixture.description, 'Reviewed requirements')
        await testWorkspace({
          context,
          worker,
          fixture,
          click,
          visible,
          text,
          size,
          screenshot,
          output,
          jobPage: job,
          session,
        })
      } else await click('Cancel transfer')
      const calls = await worker.evaluate(() => globalThis.calls)
      assert.doesNotMatch(JSON.stringify(calls), /Local text only|private sentinel|\/apply/)
      assert.equal(calls.filter((c) => c.path.endsWith('tailor-reviewed')).length, fixture ? 1 : 0)
      if (fixture)
        assert.equal(calls.find((c) => c.path.endsWith('tailor-reviewed')).body.reviewed, fixture.description)
      assert.equal(await job.locator('textarea').inputValue(), 'private sentinel')
      assert.doesNotMatch(
        JSON.stringify(await worker.evaluate(() => chrome.storage.session.get(null))),
        /Reviewed|R123|Juniper/,
      )
    }
    console.log('Native side panel passed', host, await worker.evaluate(() => navigator.userAgent))
  } finally {
    await context.close()
  }
}
