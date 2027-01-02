import { createElement } from 'react'
import userEvent from '@testing-library/user-event'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Autofill } from '../../../extension/src/Autofill'
import { afterEach, it, expect, vi } from 'vitest'
import { application, forms, profile } from '../../../extension/tests/forms.mjs'
import { applicationForm } from '../../../extension/src/applicationForm'
import { proposals, approved } from '../../../extension/src/proposals'

afterEach(() => {
  document.body.replaceChildren()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  vi.restoreAllMocks()
})
function prepare(platform = 'Workday') {
  vi.stubGlobal('chrome', {
    runtime: {
      connect: () => ({ disconnect: vi.fn(), onDisconnect: { addListener: vi.fn(), removeListener: vi.fn() } }),
      sendMessage: async ({ type }) => ['authorizeField', 'confirmField'].includes(type),
    },
  })
  document.body.innerHTML = application(platform)
  const listing = { platform, externalId: '42' }
  vi.stubGlobal('offerPlusCapture', () => listing)
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}])
  const request = { listing, token: crypto.randomUUID(), expires: Date.now() + 60000 }
  vi.stubGlobal('getComputedStyle', () => ({ visibility: 'visible' }))
  const fields = applicationForm(request)
  const rows = proposals(fields, profile)
  return { rows, listing, request, apply: () => applicationForm({ ...request, answers: approved(rows) }) }
}
//= openspec/changes/add-reviewed-autofill/specs/reviewed-autofill/spec.md#requirement-limited-writes
//# The extension SHALL write only explicitly approved, unambiguous application fields with separate permission for each existing answer replaced.
for (const platform of Object.keys(forms))
  it(platform + ' fills only exact approved matches', async () => {
    const { rows, apply } = prepare(platform)
    const form = document.querySelector('form')
    const inputs = [...form.querySelectorAll('input')]
    expect(inputs[0].value).toBe('')
    expect(rows[1].include).toBe(false)
    rows[0].value = 'Mira P'
    rows[2].include = false
    const outcomes = await apply()
    expect(inputs.slice(0, 4).map((el) => el.value)).toEqual([
      'Mira P',
      'kept@example.test',
      '',
      profile.linkedin,
    ])
    expect(inputs.slice(-3).every((el) => !el.value || !el.checked)).toBe(true)
    expect(document.querySelector('input[name=disability]').value).toBe('')
    expect(outcomes[0]).toBe('Changed')
    if (platform !== 'Lever') {
      expect(inputs.slice(4, 9).map((el) => el.value)).toEqual([
        'Example University',
        'North Studio',
        'Designer',
        'East Studio',
        'Researcher',
      ])
    } else expect(inputs.slice(4, 7).every((el) => !el.value)).toBe(true)
    expect(apply()).toBeNull()
  })
it('stops on changed controls, values, job or expiry', async () => {
  for (const change of [
    () => document.querySelector('input').replaceWith(document.querySelector('input').cloneNode()),
    () => (document.querySelector('[type=email]').value = 'another'),
    () => (document.querySelector('form').action = '/other'),
    () => (document.querySelector('label').firstChild.textContent = 'Signature'),
    () => document.querySelector('form').replaceWith(document.querySelector('form').cloneNode(true)),
    () => vi.stubGlobal('offerPlusCapture', () => ({ externalId: 'other' })),
    () => vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 90000),
  ]) {
    const { apply } = prepare()
    change()
    expect(await apply()).toBeNull()
    expect(document.querySelector('input').value).toBe('')
    vi.restoreAllMocks()
  }
})
it('rejects duplicate matches and sign-in forms, and skips missing data', () => {
  const { request } = prepare()
  const first = document.querySelector('label')
  first.after(first.cloneNode(true))
  const rows = proposals(applicationForm(request), {})
  expect(approved(rows)).toEqual([])
  expect(rows[0].reason).toMatch(/Ambiguous/)
  expect(rows[1].reason).toMatch(/Ambiguous/)
  expect(rows[2].reason).toMatch(/Missing/)
  document.querySelector('form').append(document.querySelector('[type=password]'))
  expect(applicationForm(request)).toBeNull()
})
it('stops a partial attempt on synchronous rerender', async () => {
  const { apply } = prepare()
  document.querySelector('input').oninput = () => document.querySelector('[type=tel]').remove()
  expect((await apply())[2]).toContain('Review')
  expect(document.querySelector('[type=url]').value).toBe('')
})
it('ignores hidden, disabled, conflicting and untrusted controls', () => {
  const { request } = prepare('Greenhouse')
  const form = document.querySelector('form')
  form.querySelector('input').readOnly = true
  form.querySelector('[type=email]').setAttribute('aria-label', 'Sign this application')
  form.querySelector('[type=tel]').disabled = true
  form.querySelector('[type=url]').hidden = true
  const fields = applicationForm(request)
  expect(fields.slice(0, 3).every((field) => field.reason)).toBe(true)
  expect(fields.some((field) => field.source === 'linkedin')).toBe(false)
  form.after(form.cloneNode(true))
  expect(applicationForm(request)).toBeNull()
})
it('enforces replacement at the write boundary and rejects stale and replayed commands', async () => {
  const { request } = prepare('Lever')
  const answers = [{ index: 1, value: 'other@example.test', replace: false }]
  expect((await applicationForm({ ...request, answers }))[1]).toContain('kept')
  expect(applicationForm({ ...request, answers })).toBeNull()
  expect(document.querySelector('[type=email]').value).toBe('kept@example.test')
  applicationForm(request)
  expect(applicationForm({ ...request, answers, token: 'different' })).toBeNull()
  expect(applicationForm({ ...request, listing: { platform: 'Other' } })).toBeNull()
})
it('flags native limits, invalid values and source fallbacks', async () => {
  const { request } = prepare('Lever')
  document.querySelector('input').maxLength = 2
  document.querySelector('input[type=tel]').setAttribute('aria-invalid', 'true')
  const rows = proposals(applicationForm(request), {
    first_name: 'Mira',
    last_name: 'Park',
    contactData: profile.contactData,
  })
  expect(rows[0].origin).toBe('Name › First and last name')
  const results = await applicationForm({ ...request, answers: approved(rows) })
  expect(results[0]).toContain('too long')
  expect(results[2]).toContain('validation')
})
//= openspec/changes/add-reviewed-autofill/specs/reviewed-autofill/spec.md#requirement-safe-field-location
//# The panel SHALL scroll only to the original unchanged control in the verified job and document without writing or triggering an action.
it('scrolls only to the original field after a fill and refuses stale references', async () => {
  const { request, apply } = prepare()
  const node = document.querySelector('input')
  const scroll = vi.spyOn(node, 'scrollIntoView')
  const show = () => applicationForm({ ...request, show: 0 })
  expect(show()).toBe(false)
  await apply()
  expect(show()).toBe(true)
  expect(node.value).toBe('Mira')
  node.replaceWith(node.cloneNode())
  expect(show()).toBe(false)
  expect(scroll).toHaveBeenCalledTimes(1)
})
it('distinguishes sensitive topics without matching fragments of unrelated words', () => {
  const { request } = prepare('Greenhouse')
  const form = document.querySelector('form')
  for (const title of [
    'Salary',
    'Compensation',
    'Criminal record',
    'Background check',
    'Date of birth',
    'Age',
    'Pronouns',
    'Work authorisation',
    'EEO',
  ]) {
    form.innerHTML =
      '<fieldset><legend>' +
      title +
      '</legend><label>Email<input name=email value=private></label></fieldset>'
    const fields = applicationForm(request)
    expect(fields[0].reason).toContain('Protected')
    expect(JSON.stringify(fields)).not.toContain('private')
  }
  form.innerHTML =
    '<section aria-label="Managed preferences"><label>Email<input name=email></label></section>'
  expect(applicationForm(request)[0].source).toBe('contactData.email')
})
it('does not use ordinary contact labels as a signature or demographic answer', () => {
  const { request } = prepare('Greenhouse')
  const form = document.querySelector('form')
  form.innerHTML =
    '<fieldset><legend>Signature</legend><label>First name<input name="first_name"></label></fieldset><section><h3>Self identification</h3><label>Email<input name="email"></label></section>'
  const fields = applicationForm(request)
  expect(fields).toHaveLength(2)
  expect(approved(proposals(fields, profile))).toEqual([])
})
it('maps numeric education ids and skips the search input even with a supported label', () => {
  const { request } = prepare('Greenhouse')
  const form = document.querySelector('form')
  form.innerHTML =
    '<label>Degree<input id="degree--1"></label><label>Degree<input id="degree--0"></label><label class="select__control">School<input id="school--1" role="combobox"></label>'
  const fields = applicationForm(request)
  expect(fields.map((field) => field.source)).toEqual([
    'educationData.1.degree',
    'educationData.0.degree',
    undefined,
  ])
  expect(fields[2].reason).toContain('manual')
})
it('treats a numbered React Select as an unverified school and keeps verified siblings retryable', async () => {
  const { request } = prepare('Greenhouse')
  const search = document.querySelector('[role=combobox]')
  search.id = 'school--2'
  const getter = vi.spyOn(search, 'value', 'get')
  document.getElementById('school--0').value = 'Example University'
  const fields = applicationForm(request)
  expect(fields.find((field) => field.unverifiedRow === 'educationData.2')?.source).toBeUndefined()
  const rows = proposals(fields, profile)
  await applicationForm({ ...request, answers: approved(rows) })
  expect(document.getElementById('degree--0').value).toBe('BS')
  expect(document.getElementById('school--1').value).toBe('')
  expect(getter).not.toHaveBeenCalled()
})
it('reports a delayed controlled rejection with no automatic retry', async () => {
  const { apply } = prepare()
  const first = document.querySelector('input')
  let edits = 0
  first.oninput = () => {
    edits++
    setTimeout(() => {
      first.value = ''
    }, 60)
  }
  expect((await apply())[0]).toBe('Review · value not retained')
  expect(edits).toBe(1)
})
//= openspec/changes/add-reviewed-autofill/specs/reviewed-autofill/spec.md#requirement-repeated-record-identity
//# The panel SHALL withhold ambiguous employment and education rows when existing answers do not identify a unique matching profile record.
it('never pairs an existing employer with the wrong job or duplicates it in a blank row', async () => {
  const { request } = prepare()
  const companies = document.querySelectorAll('[data-automation-id=company]')
  const titles = document.querySelectorAll('[data-automation-id=jobTitle]')
  companies[0].value = 'East Studio'
  const attempt = async () => {
    const rows = proposals(applicationForm(request), profile)
    const outcomes = await applicationForm({ ...request, answers: approved(rows) })
    expect(rows[6].reason).toContain('manual')
    expect(outcomes[6]).toBe('Skipped')
  }
  await attempt()
  expect([...titles].map((n) => n.value)).toEqual(['', ''])
  expect(companies[1].value).toBe('')
  companies[1].value = 'North Studio'
  await attempt()
  expect([...titles].map((n) => n.value)).toEqual(['', ''])
})
for (const lock of ['readonly', 'disabled', 'aria-readonly', 'aria-disabled', 'role', 'protected']) {
  for (const platform of ['Workday', 'Greenhouse']) {
    it(platform + ' leaves unreadable rows and displaced peers manual with ' + lock, async () => {
      const { request } = prepare(platform)
      const work = platform === 'Workday'
      const locked = document.querySelector(work ? '[data-automation-id=company]' : '#degree--0')
      locked.value = work ? 'East Studio' : 'MS'
      const stale = approved(proposals(applicationForm(request), profile))
      if (lock === 'protected') locked.parentElement.setAttribute('aria-label', 'Signature')
      else locked.setAttribute(lock, lock === 'role' ? 'combobox' : 'true')
      const getter = vi.spyOn(locked, 'value', 'get')
      expect(await applicationForm({ ...request, answers: stale })).toBeNull()
      const group = work ? 'jobData' : 'educationData'
      const attempt = async () => {
        const fields = applicationForm(request)
        const rows = proposals(fields, profile)
        const results = await applicationForm({ ...request, answers: approved(rows) })
        expect(document.querySelector('.person').value).toBe('Mira')
        expect(document.querySelector(work ? '[data-automation-id=jobTitle]' : '#school--0').value).toBe('')
        const peer = work
          ? document.querySelectorAll('[data-automation-id=company]')[1]
          : document.querySelector('#school--1')
        expect(peer.value).toBe('')
        expect(getter).not.toHaveBeenCalled()
        const marker = fields.find((field) => field.unverifiedRow === group + '.0')
        expect(marker.source).toBeUndefined()
        expect(marker.currentValue).toBeUndefined()
        expect(marker.existing).toBeUndefined()
        for (const [index, row] of rows.entries()) {
          if (!row.source?.startsWith(group)) continue
          expect(row.value).toBe('')
          expect(row.reason).toMatch(/manual/)
          expect(results[index]).not.toContain('Changed')
        }
      }
      await attempt()
      await attempt()
    })
  }
}

it('blocks mismatched school, reversed degree-only rows and nonunique anchors, but retries a matching row', async () => {
  const { request } = prepare('Greenhouse')
  const school = document.querySelector('[name*=school_name]')
  const degree = document.getElementById('degree--0')
  const second = document.getElementById('degree--1')
  const attempt = async (data = profile) => {
    const rows = proposals(applicationForm(request), data)
    return applicationForm({ ...request, answers: approved(rows) })
  }
  school.value = 'Sample Institute'
  await attempt()
  expect(degree.value).toBe('')
  expect(second.value).toBe('')
  school.value = ''
  degree.value = 'MS'
  await attempt()
  expect(school.value).toBe('')
  school.value = 'Example University'
  degree.value = ''
  await attempt({
    ...profile,
    educationData: [profile.educationData[0], { school: school.value, degree: 'MA' }],
  })
  expect(degree.value).toBe('')
  degree.oninput = () => {
    degree.value = ''
    degree.oninput = null
  }
  await attempt()
  expect(degree.value).toBe('')
  await attempt()
  expect(degree.value).toBe('BS')
  expect(school.value).toBe('Example University')
})
//= openspec/changes/add-reviewed-autofill/specs/reviewed-autofill/spec.md#requirement-protected-ancestors
//# The adapter SHALL exclude ordinary inputs inside protected sections at every nesting level and recheck that context before writing.
it('keeps all nested protected groups manual and checks changed outer names again', async () => {
  const { request } = prepare('Greenhouse')
  const form = document.querySelector('form')
  const control = '<section><h4>Contact</h4><label>First name<input name="first_name"></label></section>'
  const sensitive = [
    '<fieldset><legend>Signature</legend>' + control + '</fieldset>',
    '<section><header><h2>Attestation</h2></header>' + control + '</section>',
    '<div aria-label="Voluntary disclosure">' + control + '</div>',
    '<span id="heading">Demographics</span><section aria-labelledby="heading">' + control + '</section>',
    '<div data-automation-id="selfIdentification">' + control + '</div>',
    '<div class="consent-block">' + control + '</div>',
  ]
  for (const group of sensitive) {
    form.innerHTML =
      group + '<section><h2>Personal details</h2><label>Email<input name=email></label></section>'
    const rows = proposals(applicationForm(request), profile)
    expect(rows[0].source).toBeUndefined()
    expect(approved(rows).map((item) => item.index)).toEqual([1])
  }
  form.innerHTML = '<section aria-label="Applicant">' + control + '</section>'
  const rows = proposals(applicationForm(request), profile)
  expect(rows[0].include).toBe(true)
  form.firstChild.setAttribute('aria-label', 'Certifications and consent')
  expect(await applicationForm({ ...request, answers: approved(rows) })).toBeNull()
  expect(form.querySelector('input').value).toBe('')
})
function panel() {
  const job = {
    platform: 'Lever',
    externalId: 'r42',
    company: 'Studio',
    title: 'Designer',
    link: forms.Lever.url,
  }
  const snapshot = {
    job,
    tabId: 4,
    documentId: 'page',
    connection: 'first',
    key: 'verified',
    expires: Date.now() + 60000,
  }
  const fixture = {
    grantId: 'original',
    key: snapshot.key,
    frameId: 0,
    documentId: 'page',
    writes: [],
    fields: [
      { label: 'Email', source: 'contactData.email', existing: true },
      { label: 'Phone', source: 'contactData.phoneNumber' },
      { label: 'GitHub', source: 'github' },
    ],
  }
  const sendMessage = vi.fn(async ({ type }) => {
    if (type === 'panelGrant') return { value: { grantId: fixture.grantId } }
    return { value: { key: fixture.key } }
  })
  const executeScript = vi.fn(async ({ target, args: [message] }) => {
    expect(target).toEqual({ tabId: 4, documentIds: ['page'] })
    const { frameId, documentId, fields } = fixture
    if (message.validate) return [{ frameId, documentId, result: !fixture.changed }]
    if (message.answers) fixture.writes.push(message.answers)
    return [{ frameId, documentId, result: message.answers ? ['Changed', 'Skipped', 'Missing'] : fields }]
  })
  const onMessage = { addListener: vi.fn(), removeListener: vi.fn() }
  vi.stubGlobal('chrome', { runtime: { sendMessage, onMessage, onConnect: onMessage }, scripting: { executeScript } })
  const drafts = new Map()
  const mount = () => render(createElement(Autofill, { job, snapshot, drafts }))
  const view = mount()
  const click = (text) => fireEvent.click(screen.getByText(text))
  click('Review autofill')
  const pick = (data = profile) =>
    fireEvent.change(screen.getByLabelText('Profile JSON'), {
      target: { files: [new File([JSON.stringify(data)], 'test.json')] },
    })
  return { fixture, pick, click, sendMessage, view, executeScript, drafts, mount }
}
//= openspec/changes/add-reviewed-autofill/specs/reviewed-autofill/spec.md#requirement-actionable-review
//# The panel SHALL announce grouped outcomes with errors first and support keyboard dismissal back to the review button.
it('shows local sources, requires nonempty edits, and only passes selected values to the bound document', async () => {
  const { fixture, pick, click, sendMessage, executeScript } = panel()
  pick()
  await screen.findByText('Proposed answers')
  expect(screen.getByText(/Missing from profile/)).toBeInTheDocument()
  expect(JSON.stringify(executeScript.mock.calls)).not.toContain(profile.contactData.email)
  click('Cancel autofill')
  expect(fixture.writes).toHaveLength(0)
  click('Review autofill')
  pick()
  await screen.findByText('Proposed answers')
  click('Replace existing Email')
  click('Fill Phone')
  const input = screen.getByLabelText('Email')
  fireEvent.change(input, { target: { value: '' } })
  expect(screen.getByText('Fill selected (0)')).toBeDisabled()
  fireEvent.change(input, { target: { value: 'edited@example.test' } })
  expect(screen.getByLabelText('Replace existing Email')).not.toBeChecked()
  expect(screen.getByText('Fill selected (0)')).toBeDisabled()
  click('Replace existing Email')
  click('Fill selected (1)')
  await screen.findByText('Email · Changed')
  expect(fixture.writes).toEqual([[{ index: 0, value: 'edited@example.test', replace: true }]])
  expect(JSON.stringify(sendMessage.mock.calls)).not.toMatch(/edited|Mira|sentinel/)
  expect(screen.getByText(/Do it yourself 1/)).toHaveAttribute('class', 'summary')
  await userEvent.keyboard('{Escape}')
  expect(await screen.findByText('Review autofill')).toHaveFocus()
})
it('rejects mismatched frames, documents, invalid JSON and missing forms', async () => {
  const { fixture, pick } = panel()
  const file = (item) =>
    fireEvent.change(screen.getByLabelText('Profile JSON'), { target: { files: [item] } })
  file({ size: 10000001 })
  await screen.findByText(/larger than 10 MB/)
  file({
    text: async () => {
      throw new Error('private')
    },
  })
  await screen.findByText(/Could not read/)
  file(new File(['{'], 'invalid.json'))
  await screen.findByText(/Invalid JSON/)
  pick({})
  await screen.findByText(/No matching answers/)
  // The open review heading has the same text as the launch button.
  await userEvent.keyboard('{Escape}')
  const reopen = await screen.findByRole('button', { name: 'Review autofill' })
  expect(reopen).toHaveFocus()
  await userEvent.click(reopen)
  expect(await screen.findByLabelText('Profile JSON')).toBeEnabled()
  pick('not a profile')
  await screen.findByText(/Use one JSON object/)
  for (const change of [
    { frameId: 1 },
    { frameId: 0, documentId: 'wrong' },
    { documentId: 'page', fields: null },
  ]) {
    Object.assign(fixture, change)
    pick()
    await screen.findByText(/No single supported/)
  }
  expect(fixture.writes).toEqual([])
})
it('drops unverified answers on stale job, revoked grant or late reply', async () => {
  const { fixture, pick, click, view, executeScript } = panel()
  for (const change of [{ key: 'different' }, { grantId: 'new' }, { grantId: undefined }]) {
    Object.assign(fixture, { key: 'verified', grantId: 'original' })
    pick()
    await screen.findByText('Proposed answers')
    Object.assign(fixture, change)
    click('Fill selected (1)')
    await screen.findByText(/Form or session changed/)
    expect(screen.queryByLabelText('Email')).toBeNull()
  }
  expect(fixture.writes).toEqual([])
  pick()
  view.unmount()
  await waitFor(() => expect(executeScript).toHaveBeenCalledTimes(3))
})

it('binds Workday recovery before profile selection and rejects an evidence-only change before Fill', async () => {
  const { request } = prepare()
  const waiting = { platform: 'Workday', externalId: '', waiting: true, formRequisition: 'R42' }
  let live = waiting
  vi.stubGlobal('offerPlusCapture', () => live)
  const probe = () => applicationForm({ ...request, listing: waiting, probe: 'identity' })
  const id = probe()
  expect(id).toBeTypeOf('string')
  const form = document.querySelector('form')
  form.replaceWith(form.cloneNode(true))
  expect(applicationForm({ ...request, listing: waiting, formId: id })).toBeNull()
  const formId = probe()
  expect(formId).not.toBe(id)
  const bound = { ...request, listing: waiting, formId }
  const rows = proposals(applicationForm(bound), profile)
  const answers = approved(rows)
  expect(answers.length).toBeGreaterThan(0)
  live = { ...waiting, formRequisition: undefined }
  expect(await applicationForm({ ...bound, answers })).toBeNull()
  expect(document.querySelector('.person').value).toBe('')
  expect(applicationForm({ ...bound, listing: live })).toBeNull()
})

it('revalidates an untouched form without reading answers into the probe', () => {
  const { request } = prepare()
  expect(applicationForm({ ...request, probe: true })).toBe(true)
  expect(applicationForm({ ...request, validate: true })).toBe(true)
  document.querySelector('input').value = 'changed'
  expect(applicationForm({ ...request, validate: true })).toBe(false)
})
for (const change of ['none', 'grant', 'form', 'expiry', 'job']) {
  it('returns only valid drafts without approval after ' + change, async () => {
    const { fixture, pick, click, view, drafts, mount } = panel()
    pick()
    await screen.findByText('Proposed answers')
    click('Replace existing Email')
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'edited@example.test' } })
    view.unmount()
    if (change === 'grant') fixture.grantId = 'other'
    if (change === 'form') fixture.changed = true
    if (change === 'expiry') drafts.get(4).review.expires = Date.now() - 1
    if (change === 'job') fixture.key = 'other'
    mount()
    if (change === 'none') {
      await screen.findByText('Proposed answers')
      expect(screen.getByLabelText('Email')).toHaveValue('edited@example.test')
      expect(screen.getByLabelText('Replace existing Email')).not.toBeChecked()
    } else {
      await screen.findByText(/Form or session changed/)
      expect(drafts.size).toBe(0)
      expect(screen.queryByText('Proposed answers')).toBeNull()
    }
    expect(fixture.writes).toHaveLength(0)
  })
}
