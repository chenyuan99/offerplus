import assert from 'node:assert/strict'
import { test } from 'node:test'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { application, forms, profile } from '../forms.mjs'
import { registerWorkdayRecovery } from './workday-recovery.test.mjs'

// Browser DNS is disabled. Route only the exact fixture URL to an ephemeral
// loopback server.
export function registerAutofill(runPanel) {
  registerWorkdayRecovery(runPanel)
  for (const [name, { url }] of Object.entries(forms))
    test(name + ' application in native side panel', async (t) => {
      const server = createServer((_, res) => {
        res.setHeader('Content-Type', 'text/html; charset=utf-8')
        res.end(
          application(name) +
            `<script>
        window.actions=[]
        const controlled = document.querySelector('input[data-automation-id="jobTitle"]')
        if(controlled) controlled.addEventListener('input',()=>{
          setTimeout(()=>{controlled.value='';controlled.setAttribute('aria-invalid','true')},80)
        },{once:true})
        document.addEventListener('submit',e=>{e.preventDefault();actions.push('submit')})
        document.addEventListener('click',e=>{if(e.target.closest('button')) actions.push('button')})
        document.querySelector('button').onclick=()=>{
          history.pushState({},'',location.pathname+'#experience')
          const form=document.querySelector('form')
          form.replaceChildren(form.querySelector('.person').closest('label').cloneNode(true))
        }
      </script>`,
        )
      })
      server.listen(0, '127.0.0.1')
      await once(server, 'listening')
      t.after(() => server.close())
      const requests = []
      await runPanel({
        url,
        exercise: async (helpers) => exercise(name, helpers),
        serve: async (route, uri) => {
          requests.push(route.request().method() + ' ' + uri.href)
          if (uri.href !== url || route.request().method() !== 'GET') return route.abort()
          const page = await fetch('http://127.0.0.1:' + server.address().port)
          return route.fulfill({ contentType: 'text/html; charset=utf-8', body: await page.text() })
        },
      })
      assert.deepEqual(requests, ['GET ' + url])
    })
}

async function exercise(
  name,
  { worker, job, other, reopen, click, visible, evaluate, size, screenshot, session, waitFor, command },
) {
  const grant = (value) =>
    worker.evaluate((v) => {
      globalThis.grant = v
    }, value)
  await grant('original')
  const pick = async () => {
    await visible('Profile JSON')
    await evaluate(`(()=>{
      const input=document.querySelector('.autofill input[type=file]')
      const files=new DataTransfer()
      files.items.add(new File([JSON.stringify(${JSON.stringify(profile)})],'profile.json',{type:'application/json'}))
      input.files=files.files
      input.dispatchEvent(new Event('change',{bubbles:true}))
    })()`)
    await visible('Proposed answers')
  }
  const fill = async () => {
    const label = await evaluate("document.querySelector('.autofill button').textContent")
    await click(label)
  }
  const person = job.locator('.person')
  const email = job.locator('input[type=email]')
  const toggle = (index) =>
    evaluate("document.querySelectorAll('.answer input[type=checkbox]')[" + index + '].click()')
  //= openspec/changes/add-reviewed-autofill/specs/reviewed-autofill/spec.md#requirement-local-review
  //# The side panel SHALL present editable, individually excludable proposals with their profile sources and job destination only on request.
  await visible('Review autofill')
  assert.equal(await evaluate("document.querySelector('[aria-selected=true]').textContent"), 'Autofill')
  assert.equal(await evaluate("document.querySelector('.autofill')===null"), true)
  await click('Review autofill')
  await visible('Profile JSON format')
  await pick()
  await visible('From Contact › Email')
  await visible('profile.json')
  await visible('On the page · kept@example.test')
  await visible('Protected · always manual')
  await visible('Replace existing Email')
  await visible(new URL(forms[name].url).hostname)
  assert.equal(await person.inputValue(), '')
  await size(160, 620)
  await size(360, 820)
  await screenshot(name + '-panel')
  await size(320, 2900)
  await screenshot(name + '-review')
  if (name === 'Lever') {
    await command('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: 'dark' }],
    })
    await screenshot(name + '-dark')
  }
  await command('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Escape',
    code: 'Escape',
    windowsVirtualKeyCode: 27,
  })
  await waitFor(() => evaluate("document.activeElement.textContent==='Review autofill'"))
  assert.equal(await person.inputValue(), '')
  await click('Review autofill')
  await pick()

  //= openspec/changes/add-reviewed-autofill/specs/reviewed-autofill/spec.md#requirement-bound-approval
  //# The extension SHALL require fresh approval after a change of active tab, document, job, form, reviewed answer, grant or account.
  await job.evaluate(() => {
    const n = document.querySelector('.person')
    n.replaceWith(n.cloneNode(true))
  })
  await fill()
  await visible('Form or session changed')
  assert.equal(await person.inputValue(), '')
  await pick()
  await email.fill('updated@example.test')
  await fill()
  await visible('Form or session changed')
  assert.equal(await person.inputValue(), '')
  await pick()
  await grant('other')
  await fill()
  await visible('Form or session changed')
  assert.equal(await person.inputValue(), '')
  await grant('original')
  if (name !== 'Lever') {
    const anchor = name === 'Workday' ? job.getByLabel('Company').first() : job.getByLabel('School').first()
    const blank = name === 'Workday' ? job.getByLabel('Job title').first() : job.getByLabel('Degree').first()
    const displaced = name === 'Workday' ? 'East Studio' : 'Sample Institute'
    await anchor.fill(displaced)
    await pick()
    await visible('Check row order · complete manually')
    await screenshot(name + '-conflict')
    await fill()
    await visible('Autofill results')
    assert.equal(await blank.inputValue(), '')
    assert.equal(await anchor.inputValue(), displaced)
    const isWork = name === 'Workday'
    const locked = isWork ? anchor : blank
    const sibling = isWork ? blank : anchor
    const peer = isWork ? job.getByLabel('Company').nth(1) : job.locator('#school--1')
    const blocked = isWork ? /Designer|Researcher|East Studio/ : /Example University|Sample Institute|BS|MS/
    for (const attribute of ['readonly', 'disabled', 'aria-readonly']) {
      await job.evaluate(() => document.querySelector('form').reset())
      await locked.fill(isWork ? 'East Studio' : 'MS')
      await pick()
      await locked.evaluate((node, key) => node.setAttribute(key, 'true'), attribute)
      await fill()
      await visible('Form or session changed')
      assert.equal(await person.inputValue(), '')
      for (let attempt = 0; attempt < 2; attempt++) {
        if (attempt) await person.fill('')
        await pick()
        assert.doesNotMatch(
          await evaluate("Array.from(document.querySelectorAll('.answer input'),n=>n.value).join('|')"),
          blocked,
        )
        await visible('Check row order · complete manually')
        if (attribute === 'readonly' && !attempt) await screenshot(name + '-locked')
        await fill()
        await visible('Autofill results')
        assert.equal(await person.inputValue(), 'Mira')
        assert.equal(await sibling.inputValue(), '')
        assert.equal(await peer.inputValue(), '')
        assert.equal(await locked.inputValue(), isWork ? 'East Studio' : 'MS')
      }
      await locked.evaluate((node, key) => node.removeAttribute(key), attribute)
    }
    // Reset only the synthetic fixture before exercising a normal fill.
    await job.evaluate(() => document.querySelector('form').reset())
    await email.fill('updated@example.test')
  }
  await pick()
  await toggle(3)
  await evaluate(`(()=>{
    const input=document.querySelector('.answer input:not([type=checkbox])')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Mira P')
    input.dispatchEvent(new Event('input',{bubbles:true}))
  })()`)
  //= openspec/changes/unify-chrome-panel/specs/panel-session/spec.md#requirement-pending-review
  //# The panel SHALL restore an unfilled draft only after validating the original tab, document, listing, account, grant, form and deadline.
  await toggle(1)
  await other.bringToFront()
  await waitFor(() => evaluate("document.querySelector('.autofill')===null"))
  assert.equal(await person.inputValue(), '')
  await job.bringToFront()
  await visible('Proposed answers')
  assert.equal(await evaluate("document.querySelector('.answer input:not([type=checkbox])').value"), 'Mira P')
  assert.equal(await evaluate("document.querySelectorAll('.answer input[type=checkbox]')[1].checked"), false)
  await toggle(1)
  await evaluate(`(()=>{
    const input=document.querySelector('.answer input[aria-label="Email"]')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'edited@example.test')
    input.dispatchEvent(new Event('input',{bubbles:true}))
  })()`)
  assert.equal(await evaluate("document.querySelectorAll('.answer input[type=checkbox]')[1].checked"), false)
  await screenshot(name+'-reapprove')
  await fill()
  await visible('Autofill results')
  await visible('Phone · Changed · check validation')
  await visible('Email · Skipped · kept existing')
  await visible('LinkedIn · Skipped')
  if (name === 'Workday') {
    await visible('Job 1 · Job title · Review · value not retained')
    assert.equal(await job.getByLabel('Last name').inputValue(), '')
  } else if (name === 'Greenhouse') {
    const degrees = await job.getByLabel('Degree').evaluateAll((inputs) => inputs.map((i) => i.value))
    assert.deepEqual(degrees, ['BS', 'MS'])
    assert.equal(await job.getByRole('combobox').inputValue(), '')
    await visible('Unsupported · complete manually')
  } else assert.equal(await job.getByLabel('Previous email').inputValue(), '')
  await visible('Needs attention')
  await size(160, 620)
  await size(320, 2900)
  await screenshot(name + '-outcomes')
  await evaluate("document.querySelector('.locate').click()")
  await waitFor(() => evaluate("!document.querySelector('.locate').disabled"))
  assert.equal(await evaluate("document.querySelector('.autofill [role=alert]')===null"), true)
  await job.evaluate(() => {
    const node = document.querySelector('.person')
    node.replaceWith(node.cloneNode(true))
  })
  await evaluate("document.querySelector('.locate').click()")
  await visible('Review the page again to locate fields')
  assert.equal(await person.inputValue(), 'Mira P')
  assert.equal(await email.inputValue(), 'updated@example.test')
  assert.equal(await job.locator('[type=url]').inputValue(), '')
  assert.equal(await job.locator('form').last().locator('input').first().inputValue(), '')
  assert.equal(await job.locator('input[name=disability]').inputValue(), '')
  assert.equal(await job.locator('[type=checkbox]').isChecked(), false)
  assert.equal(await job.locator('[type=file]').inputValue(), '')

  //= openspec/changes/add-reviewed-autofill/specs/reviewed-autofill/spec.md#requirement-field-results
  //# The panel SHALL identify changed, skipped and unresolved fields after each attempt without adding entries or clearing prior answers.
  const jobs = () => job.getByLabel('Company').evaluateAll((inputs) => inputs.map((i) => i.value))
  const expected = name === 'Lever' ? ['', ''] : ['North Studio', 'East Studio']
  assert.deepEqual(await jobs(), expected)
  await pick()
  await toggle(1)
  await fill()
  await visible('Email · Changed')
  if (name === 'Workday') {
    assert.equal(await job.getByLabel('Job title').first().inputValue(), 'Designer')
    await visible('Job 1 · Job title · Changed · check validation')
  }
  assert.equal(await email.inputValue(), profile.contactData.email)
  assert.equal(await person.inputValue(), 'Mira P')
  assert.deepEqual(await jobs(), expected)
  assert.deepEqual(await job.evaluate(() => actions), [])
  assert.equal(job.url(), forms[name].url)
  const calls = await worker.evaluate(() => globalThis.calls)
  assert.ok(
    calls.length > 0 &&
      calls.every((c) => c.path.endsWith('/auth/extension/panel') && Object.keys(c.body).length === 0),
  )
  const stored = await worker.evaluate(() =>
    Promise.all(['session', 'local', 'sync'].map((key) => chrome.storage[key].get(null))),
  )
  assert.doesNotMatch(JSON.stringify(stored), /Mira|example.test|Studio|sentinel/)

  await pick()
  await reopen()
  await visible('Review autofill')
  assert.equal(await evaluate("document.querySelector('.autofill')===null"), true)
  assert.equal(await person.inputValue(), 'Mira P')
  await click('Review autofill')
  await pick()
  await job.getByText('Next').click()
  await visible('Review autofill')
  assert.equal(await evaluate("document.querySelector('.autofill')===null"), true)
  assert.deepEqual(await job.evaluate(() => actions), ['button'])
  await click('Review autofill')
  await pick()
  await session('second')
  await visible('Review autofill')
  assert.equal(await evaluate("document.querySelector('.autofill')===null"), true)
  await visible('Review autofill')
  await click('Review autofill')
  await pick()
  await toggle(0)
  await worker.evaluate(() => {
    globalThis.hold = true
  })
  await fill()
  await waitFor(() => worker.evaluate(() => typeof globalThis.resume === 'function'))
  await other.bringToFront()
  await waitFor(() => evaluate("document.querySelector('.autofill')===null"))
  await worker.evaluate(() => globalThis.resume())
  await job.bringToFront()
  await visible('Review autofill')
  assert.equal(await person.inputValue(), 'Mira P')
  assert.deepEqual(await job.evaluate(() => actions), ['button'])
}
