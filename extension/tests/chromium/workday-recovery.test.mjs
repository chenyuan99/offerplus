import assert from 'node:assert/strict'
import { test } from 'node:test'
import { forms, profile } from '../forms.mjs'
import { toolbar } from './toolbar.test.mjs'

const listing = forms.Workday.url.replace(/\/apply$/, '')
const apply = listing + '/apply/myInformation'
const question = 'Is this form for the same job?'
const unsupported = "OfferPlus can't fill this form yet."
const form = `<form data-automation-id="applicationForm">
  <label>First name<input data-automation-id="legalNameSection_firstName"></label>
  <label>Email<input data-automation-id="email" type="email" value="kept@example.test"></label>
  <label>Disability<input name="disability"></label><button>Submit</button>
</form>`

async function exercisePanel(runPanel, exercise) {
  const visits = []
  await runPanel({
    url: listing,
    serve: async (route, url) => {
      if (![listing, apply].includes(url.href) || route.request().method() !== 'GET') return route.abort()
      visits.push(url.href)
      return route.fulfill({
        contentType: 'text/html',
        body: (url.href === listing ? forms.Workday.heading : form) +
          '<script>window.writes=[];for(const t of ["input","submit"])document.addEventListener(t,e=>{e.preventDefault();writes.push(e.type)})</script>',
      })
    },
    exercise: async (panel) => {
      await panel.worker.evaluate(() => { globalThis.grant = 'fixture' })
      await panel.visible('Req. R42')
      await panel.size(360, 810)
      await exercise(panel)
      assert.deepEqual(visits, panel.openedSecond ? [listing, apply] : [listing])
    },
  })
}

async function step(job, url, markup) {
  await job.evaluate(({ url, markup }) => {
    history.pushState({}, '', url)
    document.body.innerHTML = markup
  }, { url, markup })
}

async function captureThemes({ screenshot, command }, name) {
  for (const value of ['light', 'dark']) {
    await command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }] })
    await screenshot('Workday-' + name + '-' + value)
  }
}

async function review({ click, visible, evaluate }) {
  await click('Review autofill')
  await visible('Profile JSON')
  await evaluate(`(() => {
    const input = document.querySelector('.autofill input[type=file]')
    const files = new DataTransfer()
    files.items.add(new File([JSON.stringify(${JSON.stringify(profile)})], 'sample.json'))
    input.files = files.files
    input.dispatchEvent(new Event('change', {bubbles:true}))
  })()`)
  await visible('Proposed answers')
  await visible('Protected · always manual')
}

async function enterJob({ evaluate, click }, title, company) {
  await evaluate(`[...document.querySelectorAll('label input')].forEach((input,i)=>{
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify([title,company])}[i])
    input.dispatchEvent(new Event('input',{bubbles:true}))
  })`)
  await click('Confirm this job')
}

async function press(command, key) {
  for (const type of ['keyDown', 'keyUp'])
    await command('Input.dispatchKeyEvent', {
      type, key, code: key, windowsVirtualKeyCode: key === 'Tab' ? 9 : 13,
      text: key === 'Enter' && type === 'keyDown' ? '\r' : '',
    })
}

async function delayedSteps(panel) {
  const { job, visible, click, evaluate, waitFor } = panel
  await click('Autofill')
  await visible('Open an application form to autofill.')
  for (const url of [apply, listing + '/apply/myExperience']) {
    await step(job, url, '')
    await waitFor(() => evaluate("document.querySelector('#job-title')?.textContent === 'Designer'"))
    await click('Autofill')
    await visible(unsupported)
    if (url === apply) await captureThemes(panel, 'unsupported')
    await job.evaluate((html) => { document.body.innerHTML = html }, form)
    await visible('Review autofill')
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.job-heading > *,#current-section button')].map(n=>n.textContent)`),
      ['Workday · Req. R42', 'Designer', 'Studio', 'Review autofill'])
  }
  await captureThemes(panel, 'recovered')
  await review(panel)
  assert.deepEqual(await job.evaluate(() => writes), [])
  await click('Fill selected (1)')
  await visible('Autofill results')
  assert.deepEqual(await job.locator('input').evaluateAll((nodes) => nodes.map(n => n.value)), ['Mira', 'kept@example.test', ''])
  assert.deepEqual(await job.evaluate(() => writes), ['input'])
  await job.evaluate((html) => {
    window.addEventListener('popstate', () => { document.body.innerHTML = html }, { once: true })
    history.go(-2)
  }, forms.Workday.heading)
  await job.waitForURL(listing)
  await waitFor(() => evaluate("document.querySelector('#job-title')?.textContent === 'Designer'"))
  await visible('Req. R42')
  await visible('Studio')
}

const missingId = '<script type="application/ld+json">{"@type":"JobPosting","identifier":{"value":""}}</script>'
async function replaceForm(job) {
  await job.evaluate(() => {
    const original = document.querySelector('form')
    original.replaceWith(original.cloneNode(true))
  })
}

async function staleFill({ job, evaluate, visible }) {
  // Exercise Fill before the next polling interval can hide the reviewed controls.
  assert.equal(await evaluate(`(() => {
    const fill = [...document.querySelectorAll('button')].find(b => b.textContent === 'Fill selected (1)')
    if (!fill || fill.disabled) return false
    fill.click()
    return true
  })()`), true)
  await visible('Job details unavailable')
  assert.doesNotMatch(await evaluate('document.body.innerText'), /Use this job|Proposed answers|Review autofill|Designer/)
  assert.deepEqual(await job.evaluate(() => writes), [])
  assert.equal(await job.getByLabel('First name').inputValue(), '')
}

async function tenantChange(panel) {
  const { job, visible, evaluate, click, waitFor } = panel
  await step(job, apply.replace('/Careers/', '/Other/'), form)
  await visible('Enter job details')
  assert.doesNotMatch(await evaluate('document.body.innerText'), /Use this job|Designer|Studio/)
  assert.equal(await evaluate("document.querySelector('[role=alert] button').disabled"), true)
  await step(job, listing, forms.Workday.heading)
  // The outgoing tenant's disabled form also says "Confirm this job".
  await waitFor(() => evaluate("document.querySelector('#job-title')?.textContent === 'Designer'"))
  assert.equal(await evaluate("document.querySelector('.url').textContent"), listing)
  await click('Confirm this job')
  await step(job, apply, form)
  await review(panel)
  await job.evaluate(() => {
    document.body.insertAdjacentHTML('afterbegin', '<div data-automation-id="companyName">Another employer</div>')
  })
  await staleFill(panel)
}

async function recover(panel) {
  const { job, command, visible, evaluate, click, waitFor } = panel
  await step(job, apply, missingId + form)
  await visible(question)
  await waitFor(() => evaluate("document.activeElement === document.querySelector('[role=alert] h2')"))
  await visible('Designer · Studio · R42')
  await captureThemes(panel, 'question')
  await press(command, 'Tab')
  await press(command, 'Tab')
  assert.equal(await evaluate('document.activeElement.textContent'), 'Try again')
  await press(command, 'Enter')
  await visible('Waiting for updated job details')
  await visible(question)
  await waitFor(() => evaluate("document.activeElement === document.querySelector('[role=alert] h2')"))
  await press(command, 'Tab')
  assert.equal(await evaluate('document.activeElement.textContent'), 'Use this job')
  await press(command, 'Enter')
  await click('Review autofill')
  await visible('Profile JSON')
  await replaceForm(job)
  await visible(question)
  await click('Use this job')
  await review(panel)
  await replaceForm(job)
  await visible(question)
  assert.doesNotMatch(await evaluate('document.body.innerText'), /Proposed answers|sample.json/)
  await click('Use this job')
  await review(panel)
  // Change only the schema outside the reviewed form immediately before Fill.
  await job.evaluate(() => {
    document.querySelector('script').textContent = JSON.stringify({ '@type':'JobPosting', identifier:'R999' })
  })
  await staleFill(panel)
  await captureThemes(panel, 'conflict')
}

async function reassociate(panel) {
  const { job, worker, other, click, visible, evaluate, session } = panel
  await step(job, apply.replace('R42', 'R43'), form)
  await visible('Enter job details')
  await captureThemes(panel, 'manual')
  assert.doesNotMatch(await evaluate('document.body.innerText'), /Use this job|Designer|Studio|R42/)
  await enterJob(panel, 'First', 'One')
  await review(panel)
  await worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    await chrome.runtime.sendMessage({ type: 'toolbar', windowId: tab.windowId, tabId: tab.id })
  })
  await visible('Enter job details')
  await enterJob(panel, 'Second', 'Two')
  await visible('Review autofill')
  assert.doesNotMatch(await evaluate('document.body.innerText'), /First|One|Proposed answers|sample.json/)
  await review(panel)
  await session('another-account')
  await visible('Enter job details')
  assert.doesNotMatch(await evaluate('document.body.innerText'), /Second|Two|Proposed answers|sample.json/)
  await enterJob(panel, 'Current', 'Company')
  await review(panel)
  panel.openedSecond = true
  await other.goto(apply)
  await other.bringToFront()
  await visible('Click the OfferPlus icon')
  await toolbar()
  await visible('Confirm this job')
  assert.deepEqual(await evaluate("[...document.querySelectorAll('details input')].map(n=>n.value)"), ['', ''])
  await captureThemes(panel, 'direct')
  await enterJob(panel, 'Direct', 'New employer')
  await click('Autofill')
  await visible('Review autofill')
  await job.bringToFront()
  await visible('Enter job details')
  assert.doesNotMatch(await evaluate('document.body.innerText'), /Current|Company|Direct|New employer|sample.json/)
  assert.deepEqual(await job.evaluate(() => writes), [])
}

export function registerWorkdayRecovery(runPanel) {
  for (const direct of [true, false]) partialApplication(runPanel, direct)
  test('Workday blocks changed secondary labels and posting destinations after review', () =>
    exercisePanel(runPanel, contradictoryEvidence))
  for (const index of [1, 2])
    test('Revoking a dispatched fill before field ' + index, () =>
      exercisePanel(runPanel, (panel) => revokeDuringFill(panel, index)))
  for (const phase of ['authorizeField', 'confirmField'])
    for (const index of [1, 2])
      test('Busy renderer revoked after ' + phase + ' for field ' + index, () =>
        exercisePanel(runPanel, (panel) => busyRenderer(panel, index, phase)))
  for (const action of ['cancel', 'unchanged'])
    test('Busy renderer with ' + action + ' after final confirmation', () =>
      exercisePanel(runPanel, (panel) => busyRenderer(panel, 2, 'confirmField', action)))
  test('Workday recognizes late forms through Back and fills only selected answers', () => exercisePanel(runPanel, delayedSteps))
  test('Workday isolates same-host tenants and rejects an employer-only change before Fill', () => exercisePanel(runPanel, tenantChange))
  //= openspec/changes/add-reviewed-autofill/specs/reviewed-autofill/spec.md#requirement-bound-approval
  //# The extension SHALL require fresh approval after a change of active tab, document, job, form, reviewed answer, grant or account.
  test('Workday keyboard recovery expires on replacement and conflicting evidence', () => exercisePanel(runPanel, recover))
  test('Workday clears job and profile decisions across manual edits, accounts and tabs', () => exercisePanel(runPanel, reassociate))
}

//= openspec/changes/harden-chrome-autofill/specs/chrome-application-context/spec.md#requirement-incomplete-workday-evidence
//# The panel SHALL offer local confirmation for consistent incomplete Workday forms within the original five seconds without treating a URL hint as a verified listing.
function partialApplication(runPanel, direct) {
  const id = direct ? 'R42' : 'R43'
  const url = apply.replace('R42', id)
  const html = '<div data-automation-id="companyName">Studio</div>' + missingId + form
  test('Partial Workday application and retry on ' + (direct ? 'direct entry' : 'requisition change'), () =>
    runPanel({
      url: direct ? url : listing,
      serve: (route, uri) => uri.href === (direct ? url : listing)
        ? route.fulfill({ contentType: 'text/html', body: direct ? html : forms.Workday.heading })
        : route.abort(),
      async exercise(panel) {
        const { visible, job, click, evaluate } = panel
        if (!direct) {
          await visible('Req. R42')
          await step(job, url, html)
        }
        for (const retry of [false, true]) {
          if (retry) await click('Try again')
          await visible('Waiting for updated job details')
          await visible('Enter job details')
          await visible('Req. ' + id)
          assert.doesNotMatch(await evaluate('document.body.innerText'), /Use this job|Designer|Review autofill/)
          assert.deepEqual(await evaluate("[...document.querySelectorAll('[role=alert] input')].map(n=>n.value)"), ['', 'Studio'])
          assert.equal(await evaluate("document.querySelector('[role=alert] button').disabled"), true)
        }
        await enterJob(panel, 'New role', 'Studio')
        await visible('Review autofill')
        await click('Job')
        assert.equal(await evaluate("[...document.querySelectorAll('footer button')].every(n=>n.disabled)"), true)
        assert.deepEqual(await panel.worker.evaluate(() => calls), [])
      },
    }))
}

//= openspec/changes/harden-chrome-autofill/specs/chrome-application-context/spec.md#requirement-conflicting-workday-evidence
//# The extension SHALL block recovery and filling whenever a public Workday label or structured posting destination contradicts the current job.
async function contradictoryEvidence(panel) {
  const { job, visible, click } = panel
  const posting = (url) => '<script type="application/ld+json">' +
    JSON.stringify({ '@type': 'JobPosting', identifier: 'R42', url }) + '</script>'
  for (const conflict of [
    '<div data-automation-id="companyName">Other studio</div>',
    '<h1 data-automation-id="jobPostingHeader">Another role</h1>',
    posting(listing.replace('/Careers/', '/Other/')),
    posting(listing.replace('R42', 'R43')),
  ]) {
    await step(job, apply, forms.Workday.heading + form)
    await visible('Review autofill')
    await review(panel)
    await job.evaluate((markup) => document.querySelector('form').insertAdjacentHTML('beforebegin', markup), conflict)
    await staleFill(panel)
    await step(job, listing, forms.Workday.heading)
    await click('Confirm this job')
  }
}

//= openspec/changes/harden-chrome-autofill/specs/chrome-application-context/spec.md#requirement-live-field-consent
//# Each approved field SHALL require current consent from the reviewing panel for the same connection, grant, job, tab, document and form at execution time.
async function revokeDuringFill(panel, index) {
  const { job, worker, click, visible, waitFor, session } = panel
  const phone = '<label>Phone<input data-automation-id="phone-number"></label>'
  await step(job, apply, form.replace('</form>', phone + '</form>'))
  await review(panel)
  // Pause inside the extension's isolated world, after script dispatch. No
  // employer script or DOM attribute can acquire the release function.
  const isolated = (action) => worker.evaluate(async ({ action, index }) => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      args: [action, index],
      func: (action, index) => {
        if (action === 'install') {
          const send = chrome.runtime.sendMessage.bind(chrome.runtime)
          let count = 0
          chrome.runtime.sendMessage = async (message) => {
            if (message.type !== 'authorizeField' || ++count !== index) return send(message)
            await new Promise((resolve) => { globalThis.resumeField = resolve })
            try {
              return await send(message)
            } finally {
              globalThis.completed = true
            }
          }
        }
        if (action === 'release') globalThis.resumeField()
        return action === 'paused' ? Boolean(globalThis.resumeField) : Boolean(globalThis.completed)
      },
    })
    return result.result
  }, { action, index })
  await isolated('install')
  await click('Fill selected (2)')
  await waitFor(() => isolated('paused'))
  const expected = index === 1 ? [] : ['input']
  assert.deepEqual(await job.evaluate(() => writes), expected)
  if (index === 1) await worker.evaluate(() => chrome.storage.session.remove('session'))
  else await session('first')
  await visible(index === 1 ? 'Connect OfferPlus' : 'Review autofill')
  await isolated('release')
  await waitFor(() => isolated('completed'))
  assert.deepEqual(await job.evaluate(() => writes), expected)
  assert.equal(await job.getByLabel('Phone').inputValue(), '')
  assert.equal(await job.evaluate(() => globalThis.resumeField), undefined)
}

//= openspec/changes/harden-chrome-autofill/specs/chrome-application-context/spec.md#requirement-live-field-consent
//# Each approved field SHALL require current consent from the reviewing panel for the same connection, grant, job, tab, document and form at execution time.
async function busyRenderer(panel, index, phase, action = 'remove') {
  const { job, worker, click, evaluate, waitFor, visible } = panel
  const more = '<label>Phone<input data-automation-id="phone-number"></label>' +
    '<label>Last name<input data-automation-id="legalNameSection_lastName"></label>'
  await step(job, apply, form.replace('</form>', more + '</form>'))
  await review(panel)
  await evaluate("document.querySelectorAll('.answer input[type=checkbox]')[3].click()")
  // Hold the completed check in the panel, without altering its result.
  await evaluate(`(() => {
    const runtime = chrome.runtime
    const add = runtime.onMessage.addListener.bind(runtime.onMessage)
    const send = runtime.sendMessage.bind(runtime)
    const execute = chrome.scripting.executeScript.bind(chrome.scripting)
    chrome.scripting.executeScript = async (request) => {
      try {
        return await execute(request)
      } finally {
        if (request.args?.[0]?.answers) window.fillFinished = true
      }
    }
    let remaining = ${index}
    runtime.onMessage.addListener = (fn) => add((message, sender, reply) => {
      if (message.type !== '${phase}' || --remaining !== 0) return fn(message, sender, reply)
      window.holdCapture = true
      return fn(message, sender, (allowed) => {
        reply(allowed)
        window.approved = allowed
      })
    })
    runtime.sendMessage = async (message) => {
      const response = await send(message)
      if (message.type === 'capture' && window.holdCapture) {
        window.holdCapture = false
        await new Promise((resolve) => { window.releaseCapture = resolve })
      }
      return response
    }
  })()`)
  await click('Fill selected (2)')
  await waitFor(() => evaluate('!!window.releaseCapture'))
  const expected = index === 1 ? [] : ['input']
  assert.deepEqual(await job.evaluate(() => writes), expected)

  // A local intercepted GET holds the renderer across the positive reply and
  // the actual storage change. No wall-clock guesses or extra host permissions.
  const release = Promise.withResolvers()
  const url = new URL('/fixture-hold', apply).href
  let blocked = false
  await job.route(url, async (route) => {
    blocked = true
    await release.promise
    await route.fulfill({ body: 'ready' })
  })
  const busy = job.evaluate((url) => {
    const request = new XMLHttpRequest()
    request.open('GET', url, false)
    request.send()
    return request.responseText
  }, url)
  try {
    await waitFor(() => blocked)
    await evaluate('window.releaseCapture()')
    await waitFor(() => evaluate('window.approved === true'))
    if (action === 'remove') await worker.evaluate(() => chrome.storage.session.remove('session'))
    if (action === 'cancel') await click('Cancel autofill')
    if (action !== 'unchanged')
      await waitFor(() => evaluate("!document.body.innerText.includes('Proposed answers')"))
  } finally {
    release.resolve()
    assert.equal(await busy, 'ready')
  }
  await waitFor(() => evaluate('window.fillFinished'))
  if (action === 'remove') await visible('Connect OfferPlus')
  if (action === 'cancel') await visible('Review autofill')
  if (action === 'unchanged') await visible('Autofill results')
  const approved = action === 'unchanged'
  assert.deepEqual(await job.evaluate(() => writes), approved ? ['input', 'input'] : expected)
  assert.deepEqual(
    await job.locator('form input').evaluateAll((nodes) => nodes.map((n) => n.value)),
    [index === 1 ? '' : 'Mira', 'kept@example.test', '', approved ? '5550100' : '', ''],
  )
}
