import { execFileSync } from 'node:child_process'
import { upgrade, registerUpgrade, registerPendingUpgrade } from './upgrade.test.mjs'
import { registerAutofill } from './autofill.test.mjs'
import { test } from 'node:test'
import { registerWorkspace, testWorkspace, workspaceServer } from './workspace.test.mjs'
import { writeFileSync, mkdirSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { launch, toolbar, registerToolbar } from './toolbar.test.mjs'
import { schema } from '../listings.mjs'

const previous = Boolean(process.env.LEGACY_DIRECTORY)
const signedOut = previous || process.argv.includes('--signed-out')
const dir = resolve(process.env.PILOT_DIRECTORY || '.output/tested')
if (process.argv.includes('--autofill')) registerAutofill(runPanel)
else if (process.argv.includes('--workspace')) registerWorkspace(runPanel)
else if (process.argv.includes('--upgrade-review')) registerPendingUpgrade(runPanel, dir)
else if (previous) registerUpgrade(runPanel)
else if (signedOut) registerToolbar(runPanel)
else test('Native side panel keeps the active job and confirmation scoped', () => runPanel())

async function runPanel(fixture) {
  const tls = !fixture && !signedOut ? await workspaceServer() : null
  const context = await (previous ? upgrade : launch)(fixture?.directory ?? dir, [
    fixture?.exercise ? '--window-size=1300,3200' : '--window-size=1300,1450',
    ...(fixture?.args ?? tls?.args ?? ['--host-resolver-rules=MAP * ~NOTFOUND']),
  ])
  context.setDefaultTimeout(5000)
  try {
    let worker = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'))
    const base = 'https://jobs.test/'
    const host = await worker.evaluate(() => chrome.runtime.getManifest().host_permissions[0].slice(0, -1))
    assert.ok(['https://preview.invalid/', 'https://pilot.test/'].includes(host))
    await context.route(/^https?:/, (route) => {
      const url = new URL(route.request().url())
      if (fixture?.serve) return fixture.serve(route, url)
      if (fixture && url.origin === 'https://workspace.test') return route.continue()
      if (!['jobs.test', 'other.test'].includes(url.hostname)) return route.abort()
      return route.fulfill({
        contentType: 'text/html',
        body:
          schema({
            title: 'Product designer',
            hiringOrganization: { name: 'Juniper Studio' },
            identifier: { value: url.pathname.slice(1) },
          }) + '<form><input value="unchanged"><textarea>private sentinel</textarea></form>',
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
    async function mockServices() {
      await worker.evaluate(() => {
        globalThis.calls = []
        chrome.identity.launchWebAuthFlow = async ({ url }) => {
          const params = new URL(url).searchParams
          return params.get('redirect_uri') + '?code=synthetic&state=' + params.get('state')
        }
        globalThis.fetch = async (url, init) => {
          const path = new URL(url).pathname
          const body = init.body && JSON.parse(init.body)
          calls.push({ path, body, method: init.method })
          if (path.endsWith('/saved-jobs') && init.method === 'GET') return Response.json([globalThis.row])
          if (path.endsWith('/auth/extension/exchange'))
            return Response.json({
              access: 'ext_' + 'a'.repeat(64),
              expires_at: new Date(Date.now() + 60000).toISOString(),
            })
          if (globalThis.drop && path.endsWith('/saved-jobs')) {
            globalThis.drop = false
            globalThis.row = {
              id: '11111111-1111-4111-8111-111111111111',
              job_url: body.link,
              company_name: body.company,
              job_title: body.title,
            }
            throw new TypeError('network')
          }
          if (globalThis.hold)
            await new Promise((resolve) => {
              globalThis.resume = resolve
            })
          if (globalThis.failure) return new Response('', { status: globalThis.failure })
          const prior = globalThis.similar ? { possible_id: 8 } : { saved_id: globalThis.row?.id ?? null }
          if (path.endsWith('/jobs/check'))
            return Response.json({
              history: globalThis.application ? { application_id: 42 } : prior,
              cooldown: { state: 'untracked' },
              filings: { state: 'none' },
            })
          if (path.endsWith('/saved-jobs'))
            return Response.json({ id: '11111111-1111-4111-8111-111111111111' })
          if (path.endsWith('/auth/extension/panel')) return Response.json({ grantId: globalThis.grant })
          if (globalThis.application && path.endsWith('/tailor-reviewed'))
            return Response.json({ applicationId: 42 })
          if (path.endsWith('/tailor-reviewed'))
            return Response.json({ savedJobId: '11111111-1111-4111-8111-111111111111' })
          throw new Error('Unexpected request')
        }
      })
    }
    if (connected) {
      if (!signedOut) await session('first')
      await mockServices()
    }
    const other = context.pages()[0]
    const job = await context.newPage()
    await job.goto(fixture?.url ?? base + 'R123')
    //= openspec/changes/unify-chrome-panel/specs/panel-session/spec.md#requirement-toolbar-access
    //# The toolbar action SHALL open or refresh the side panel for the clicked tab without additional site permissions.
    assert.deepEqual(await worker.evaluate(() => chrome.runtime.getManifest().host_permissions), [host + '*'])
    assert.equal(
      await worker.evaluate(
        async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0].url,
      ),
      undefined,
    )
    async function focusEmployer() {
      await job.locator('input').click()
      assert.equal(await job.evaluate(() => document.activeElement.tagName), 'INPUT')
    }
    if (!connected) await focusEmployer()
    await delay(450)
    await toolbar()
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
    await waitFor(async () =>
      (await worker.evaluate(() => chrome.runtime.getContexts({}))).some(
        (c) => c.contextType === 'SIDE_PANEL',
      ),
    )
    let { sessionId } = await cdp.send('Target.attachToTarget', { targetId: panel.targetId })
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
      await waitFor(() => evaluate('document.activeElement?.id === ' + JSON.stringify(id)))
      assert.ok(await evaluate('document.activeElement.getBoundingClientRect().top < innerHeight'))
    }
    async function size(width, height) {
      await command('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: false,
      })
      await waitFor(() => evaluate('innerWidth === ' + width))
      assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true)
    }
    async function nativeTab() {
      await delay(500)
      const press = async (key) => {
        execFileSync('/usr/bin/xdotool', ['key', '--clearmodifiers', key])
        await delay(130)
      }
      const focus = () =>
        evaluate(
          "[document.hasFocus(),document.activeElement.id,document.activeElement.matches(':focus-visible')]",
        )
      console.log('Heading before native Tab', await focus())
      if (!process.env.CHROMIUM_147) assert.deepEqual(await focus(), [true, 'panel-heading', true])
      await visible('Click the section you want')
      await visible('press F6')
      await visible('If no outline appears, do not type.')
      if (process.env.CHROMIUM_147 && !(await focus())[0]) {
        for (let i = 1; i <= 8; i++) {
          await press('F6')
          console.log('Browser focus cycle', i, await focus())
          if ((await focus())[0]) break
        }
        assert.deepEqual(await focus(), [true, 'panel-heading', true])
      }
      await press('Tab')
      assert.deepEqual(await focus(), [true, 'section-0', true])
      if (process.env.CHROMIUM_147) {
        for (const [key, index] of [
          ['r', 1],
          ['a', 2],
          ['j', 0],
        ]) {
          await press(key)
          console.log(key, await focus())
          assert.deepEqual(await focus(), [true, 'section-' + index, true])
        }
      } else {
        await press('Right')
        assert.deepEqual(await focus(), [true, 'section-1', true])
        await press('Left')
        assert.deepEqual(await focus(), [true, 'section-0', true])
        await press('r')
        assert.deepEqual(await focus(), [true, 'section-1', true])
        await press('j')
        assert.deepEqual(await focus(), [true, 'section-0', true])
      }
      assert.equal(await job.locator('input').inputValue(), 'unchanged')
      assert.equal(await job.locator('textarea').inputValue(), 'private sentinel')
      console.log('Section shortcuts left both employer inputs unchanged')
    }
    async function reopen(navigate) {
      await worker.evaluate(async () =>
        chrome.sidePanel.close({ windowId: (await chrome.windows.getCurrent()).id }),
      )
      await waitFor(
        async () =>
          !(await worker.evaluate(() => chrome.runtime.getContexts({}))).some(
            (c) => c.contextType === 'SIDE_PANEL',
          ),
      )
      if (navigate) await navigate()
      await openAgain()
    }
    async function openAgain() {
      await delay(500)
      await toolbar()
      const target = await waitFor(async () =>
        (await cdp.send('Target.getTargets')).targetInfos.find(
          (t) => t.url.endsWith('/sidepanel.html') && t.targetId !== panel.targetId,
        ),
      )
      sessionId = (await cdp.send('Target.attachToTarget', { targetId: target.targetId })).sessionId
      await focused('panel-heading')
    }
    if (fixture?.exercise)
      return await fixture.exercise({
        worker,
        job,
        other,
        reopen,
        async reloadExtension() {
          const [updated] = await Promise.all([
            context.waitForEvent('serviceworker', { timeout: 8000, predicate: (next) => next.url() === worker.url() }),
            worker.evaluate(() => { setTimeout(() => chrome.runtime.reload(), 0) }),
          ])
          worker = updated
          await mockServices()
          await openAgain()
          return worker
        },
        click,
        visible,
        evaluate,
        size,
        screenshot,
        session,
        waitFor,
        command,
      })
    //= openspec/changes/add-job-side-panel/specs/job-side-panel/spec.md#requirement-explicit-panel-access
    //# The extension SHALL offer an explicitly opened side panel with keyboard-accessible job checks and saving directly from the toolbar.
    await visible('R123')
    //= openspec/changes/unify-chrome-panel/specs/panel-session/spec.md#requirement-section-navigation
    //# The panel SHALL expose keyboard tabs for Job, Résumé and Autofill with visible Job actions disabled until safe.
    await focused('panel-heading')
    if (!connected) await nativeTab()
    if (!connected && process.env.CHROMIUM_147) {
      assert.match(await worker.evaluate(() => navigator.userAgent), /Chrome\/147\./)
      await reopen(async () => {
        await job.goto(base + 'R126')
        await focusEmployer()
      })
      await visible('R126')
      await nativeTab()
      return
    }
    await evaluate("document.querySelector('[role=tab]').focus()")
    await key('ArrowLeft', 37)
    await visible('Open an application form to autofill.')
    await focused('section-2')
    await key('ArrowRight', 39)
    await focused('section-0')
    assert.equal(await evaluate("document.querySelector('[aria-selected=true]').textContent"), 'Job')
    assert.match(await text(), /Product designer[\s\S]*Juniper Studio/)
    for (const width of [600, 400, 360, 320, 200, 180, 160]) {
      await size(width, 540)
      assert.ok(
        await evaluate("document.querySelector('footer').getBoundingClientRect().bottom<=innerHeight"),
      )
    }
    await size(320, 540)
    const border = () => evaluate("getComputedStyle(document.querySelector('details input')).borderColor")
    assert.equal(await border(), 'rgb(139, 105, 118)')
    await screenshot(connected ? 'panel-start' : 'panel-offline')
    await evaluate(`(()=>{
      const title=document.querySelector('#job-title')
      title.textContent='Principal designer for international accessibility and software engineering'
      const sizes=[...document.querySelectorAll('main *')].map(el=>[el,parseFloat(getComputedStyle(el).fontSize)])
      sizes.forEach(([el,size])=>{el.style.fontSize=size*2+'px'})
    })()`)
    assert.ok(
      await evaluate(
        "document.documentElement.scrollWidth<=innerWidth && document.querySelector('[role=tabpanel]').scrollWidth<=document.querySelector('[role=tabpanel]').clientWidth",
      ),
    )
    assert.ok(await evaluate("document.querySelector('footer').getBoundingClientRect().bottom<=innerHeight"))
    await screenshot('panel-text-zoom')
    await evaluate(`document.querySelectorAll('main *').forEach(el=>el.style.removeProperty('font-size'))
      document.querySelector('#job-title').textContent='Product designer'`)

    if (signedOut) {
      assert.ok(await evaluate("document.querySelector('footer button').disabled"))
      assert.deepEqual(await worker.evaluate(() => calls), [])
      await screenshot(previous ? 'panel-upgrade' : 'panel-signed-out')
      if (previous) await visible('Reconnect OfferPlus to keep saving jobs.')
      else assert.doesNotMatch(await text(), /Reconnect/)
      for (const section of ['Autofill', 'Job', 'Résumé']) {
        await click(section)
        await visible(previous ? 'Reconnect' : 'Connect OfferPlus')
        assert.equal(await evaluate("document.querySelectorAll('#connect').length"), 1)
      }
      await click(previous ? 'Reconnect' : 'Connect OfferPlus')
      await visible('OfferPlus connected.')
      assert.doesNotMatch(await text(), /Reconnect/)
      assert.equal(await evaluate("document.querySelector('[aria-selected=true]').textContent"), 'Résumé')
      await click('Job')
      await visible('R123')
      await worker.evaluate(() => {
        globalThis.drop = true
      })
      await click('Save job')
      await visible('Connection lost. Result unconfirmed. Retry safely.')
      await other.bringToFront()
      await delay(650)
      await job.bringToFront()
      await visible('Save unconfirmed. Retry Save job to check first.')
      await click('Save job')
      await visible('Saved ✓')
      const saves = await worker.evaluate(() => calls.filter((c) => c.path.endsWith('/saved-jobs')))
      assert.equal(saves.length, 2)
      assert.deepEqual(
        saves.map((call) => call.method),
        ['POST', 'GET'],
      )
      console.log('Lost response recovered by saved ID, title, employer and URL', saves[0].body)
      return await worker.evaluate(() => chrome.storage.local.get(null))
    }
    if (!connected) {
      assert.match(await text(), /Offline preview/)
      assert.ok(await evaluate("document.querySelector('footer button').disabled"))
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
      assert.equal(await worker.evaluate(() => calls.length), 3)
      await click('Résumé')
      await click('Tailor in ResumeGPT')
      await visible('Review description')
      assert.equal(await evaluate('document.querySelector("textarea").value'), '')
      await focused('approved-description')
      await command('Input.insertText', { text: 'Local text only' })
      await key('Escape', 27)
      await waitFor(() => evaluate('document.activeElement.textContent.trim()==="Tailor in ResumeGPT"'))
      assert.equal(await worker.evaluate(() => calls.length), 3)
      await click('Tailor in ResumeGPT')
      await visible('Review description')
      await command('Input.insertText', { text: 'Local text only' })
      await screenshot('panel-review')
    }
    //= openspec/changes/add-job-side-panel/specs/job-side-panel/spec.md#requirement-scoped-job-review
    //# The panel SHALL suspend stale job actions across tab, document or account changes until the user reviews the active job.
    const second = await context.newPage()
    const switched = Date.now()
    await second.goto('https://other.test/R124')
    await visible('Click the OfferPlus icon in the toolbar to read this page.')
    assert.ok(Date.now() - switched < 1000)
    assert.equal(
      await evaluate("document.querySelector('#review-error').getAttribute('aria-live')"),
      'polite',
    )
    assert.equal(await evaluate("document.querySelectorAll('[role=alert]').length"), 0)
    assert.doesNotMatch(await text(), /R123|R124|Saved ✓|Approve and open/)
    await screenshot(connected ? 'panel-access' : 'offline-access')
    await toolbar()
    await visible('R124')
    await visible('Confirm this job')
    assert.doesNotMatch(await text(), /R123|Approve and open/)
    assert.ok(await evaluate("document.querySelector('footer button').disabled"))
    await command('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: 'dark' }],
    })
    await size(280, 820)
    assert.equal(
      await evaluate("getComputedStyle(document.querySelector('[role=tab]')).backgroundColor"),
      'rgba(0, 0, 0, 0)',
    )
    assert.equal(await border(), 'rgb(145, 127, 135)')
    await screenshot(connected ? 'panel-change' : 'offline-change')
    // Effective layout width of a 320px panel at 200% zoom.
    await size(160, 410)
    await size(280, 820)
    await click('Confirm this job')
    if (connected) {
      await click('Check job')
      await visible('Refresh checks')
    }
    await evaluate("document.querySelector('summary').focus()")
    const paused = async () => {
      await visible('Waiting for updated job details')
      await delay(1500)
      assert.doesNotMatch(await text(), /Refresh checks|Saved ✓|Confirm this job|Mark as applied/)
      assert.ok(await evaluate('[...document.querySelectorAll("footer button")].every(b => b.disabled)'))
    }
    const change = (id, title, name) => second.evaluate(({ id, title, name }) => {
      const tag = document.querySelector('script[type="application/ld+json"]')
      const data = JSON.parse(tag.textContent)
      if (id) data.identifier.value = id
      if (title) data.title = title
      if (name) data.hiringOrganization.name = name
      tag.textContent = JSON.stringify(data)
    }, { id, title, name })
    const navigate = (id) => second.evaluate((id) => history.pushState(null, '', '/' + id), id)
    // Shared URL with identical details, then new details before the URL.
    await change('R777')
    await paused()
    await change('R777', 'Visual designer', 'Elm Group')
    await paused()
    await navigate('R777')
    await visible('Req. R777')
    await focused('job-title')
    assert.ok(await evaluate('[...document.querySelectorAll("footer button")].every(b => b.disabled)'))
    await screenshot(connected?'panel-mutated':'offline-mutated')
    await click('Confirm this job')
    await second.evaluate(() => {
      const h = document.createElement('h1')
      h.textContent = 'Different heading'
      document.body.prepend(h)
    })
    await paused()
    await second.evaluate(() => document.querySelector('h1').remove())
    await visible('Visual designer')
    await click('Confirm this job')
    // Destination and ID arrive while the old employer and role remain.
    await navigate('R125')
    await paused()
    await change('R125')
    await paused()
    await change('R125', 'Analyst')
    await paused()
    await change('R125', 'Analyst', 'Oak Labs')
    await visible('Req. R125')
    await screenshot(connected?'panel-delayed':'offline-delayed')
    assert.doesNotMatch(await text(), /R124/)
    await click('Confirm this job')
    if (connected) {
      await worker.evaluate(() => {
        globalThis.hold = true
      })
      await click('Check job')
      await waitFor(() => worker.evaluate(() => Boolean(globalThis.resume)))
      await job.bringToFront()
      await visible('R123')
      await worker.evaluate(() => {
        globalThis.hold = false
        resume()
      })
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
      await visible('Check this job before opening')
      assert.doesNotMatch(await text(), /Previous job|Approve and open|Similar role/)
      await click('Job')
      await session('expiring', 1300)
      await visible('Check job')
      await visible('Connect OfferPlus')
      await visible('Session expired. Connect OfferPlus again.')
      await waitFor(() => evaluate("document.querySelector('#connect')?.textContent === 'Connect OfferPlus'"))
      assert.ok(await evaluate('[...document.querySelectorAll("footer button")].every(b => b.disabled)'))
      assert.deepEqual(await worker.evaluate(() => chrome.storage.session.get(null)), {})
      await session('third')
      await waitFor(() => evaluate("!document.querySelector('footer button').disabled"))
      assert.doesNotMatch(await text(), /Session expired/)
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
      await visible('Connect OfferPlus')
      assert.deepEqual(await worker.evaluate(() => chrome.storage.session.get(null)), {})
      await session('last')
      await waitFor(() => evaluate("!document.querySelector('footer button').disabled"))
      await worker.evaluate(() => {
        globalThis.failure = 0
        globalThis.similar = false
      })
      await worker.evaluate((active) => {
        globalThis.application = active
      }, Boolean(fixture))
      await click('Check job')
      await visible('Refresh checks')
      await click('Résumé')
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
    if (!fixture) {
      await reopen(async () => {
        await job.bringToFront()
        await job.goto(base + 'R126')
        if (!connected) await focusEmployer()
      })
      await visible('R126')
      if (!connected) await nativeTab()
      assert.doesNotMatch(await text(), /R123|Saved ✓|Approve and open/)
      const store = await context.newPage()
      await store.route('https://chromewebstore.google.com/**', (route) => route.continue())
      await store.goto('https://chromewebstore.google.com/')
      await delay(450)
      await toolbar()
      await visible('OfferPlus can’t read this page.')
      await screenshot('panel-restricted')
      await other.goto('chrome://settings/')
      await other.bringToFront()
      await visible('OfferPlus can’t read this page.')
      assert.doesNotMatch(await text(), /R123|Juniper/)
      await job.bringToFront()
      await visible('R126')
      await job.route('https://jobs.test/document.pdf', (route) =>
        route.fulfill({ contentType: 'application/pdf', body: '%PDF-1.4\n%%EOF' }),
      )
      await job.goto(base + 'document.pdf')
      await visible('OfferPlus can’t read this page.')
      await delay(550)
      await visible('OfferPlus can’t read this page.')
    }
    console.log('Native side panel passed', host, await worker.evaluate(() => navigator.userAgent))
  } finally {
    tls?.close()
    await context.close()
  }
}
