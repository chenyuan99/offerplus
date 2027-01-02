import userEvent from '@testing-library/user-event'
import { supabase } from '../lib/supabase'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createElement, useState } from 'react'
import { createHash } from 'node:crypto'
import { ResumeVersions } from '../components/ResumeVersions'
import { afterEach, expect, it, vi } from 'vitest'
import { applicationForm } from '../../../extension/src/applicationForm'
import { JobReview } from '../../../extension/src/JobReview'
import { postingChanged } from '../../../extension/src/usePanel'
import { startWorker } from '../../../extension/src/worker'
import { PanelWorkspace } from '../components/PanelWorkspace'

const web = 'https://www.offerplus.io'
const id = 'a'.repeat(32)
const bookmark = crypto.randomUUID()
const version = { id: crypto.randomUUID(), name: 'Design', resume_text: 'Java' }
const owner = crypto.randomUUID()
const grant = crypto.randomUUID()
const listing = {
  title: 'Designer',
  company: 'Studio',
  platform: 'Lever',
  link: 'https://jobs.example.test/R1',
  externalId: 'R1',
  sponsorship: 'Not stated',
}
const job = { applicationId: 42, savedJobId: null, company: listing.company, title: listing.title }
function events() {
  const listeners = new Set()
  return {
    addListener: (fn) => listeners.add(fn),
    removeListener: (fn) => listeners.delete(fn),
    emit: (...args) => [...listeners].map((fn) => fn(...args)),
  }
}

// Wire the real toolbar, worker, side panel and private editor together in memory.
// Only Chrome APIs and the remote data layer are fakes.
function browser() {
  const state = {
    active: 1,
    actor: 'sidepanel',
    history: { saved_id: null },
    readback: [{ id: bookmark, job_title: listing.title, company_name: listing.company, job_url: listing.link }],
    application: true,
    allowed: true,
    listing: { ...listing },
    requests: [],
    messages: [],
    session: {
      identity: 'first',
      access: 'synthetic',
      expires_at: new Date(Date.now() + 60000).toISOString(),
    },
  }
  const getURL = (path) => 'chrome-extension://' + id + '/' + path
  const runtime = {
    id,
    getURL,
    getManifest: () => ({
      host_permissions: [state.offline ? 'https://preview.invalid/*' : 'https://api.test/*'],
    }),
    onInstalled: events(),
    onConnectExternal: events(),
    onConnect: events(),
    onMessage: events(),
    sendMessage(message) {
      return new Promise((resolve) => {
        const sender = { id, url: getURL(state.actor + '.html') }
        const results = runtime.onMessage.emit(message, sender, resolve)
        if (!results.includes(true)) resolve(null)
      })
    },
    connect(client, { name }) {
      expect(client).toBe(id)
      const incoming = events()
      const outgoing = events()
      const onDisconnect = events()
      const disconnect = () => onDisconnect.emit()
      const port = {
        name,
        onMessage: outgoing,
        onDisconnect,
        disconnect,
        postMessage: (m) => queueMicrotask(() => incoming.emit(m)),
        sender: { tab: { id: 2 }, frameId: 0, origin: web, url: state.url },
      }
      state.port = port
      queueMicrotask(() => runtime.onConnectExternal.emit(port))
      return {
        onMessage: incoming,
        onDisconnect,
        disconnect,
        postMessage: (m) => {
          state.messages.push(m)
          queueMicrotask(() => outgoing.emit(m))
        },
      }
    },
  }
  const tabs = {
    onActivated: events(),
    onRemoved: events(),
    onUpdated: events(),
    query: async () => [{ id: state.active, windowId: 3 }],
    create: vi.fn(async () => ({ id: 2 })),
    get: async (tab) => ({ active: tab === state.active }),
    update: async (tab, options) => {
      if (options.url) state.url = options.url
      state.active = tab
      tabs.onActivated.emit({ tabId: tab, windowId: 3 })
    },
  }
  const storage = {
    local: {
      get: async () => ({ reconnect: state.reconnect }),
      set: async (v) => {
        state.reconnect = v.reconnect
      },
      remove: async () => {
        state.reconnect = false
      },
    },
    onChanged: events(),
    session: {
      get: async () => ({ session: state.session }),
      remove: async () => {
        state.session = undefined
      },
      set: async (values) => {
        state.session = values.session
      },
    },
  }
  const identity = {
    getRedirectURL: () => 'https://' + id + '.chromiumapp.org/offerplus',
    launchWebAuthFlow: async ({ url }) =>
      identity.getRedirectURL() + '?code=synthetic&state=' + new URL(url).searchParams.get('state'),
  }
  const chrome = {
    action: { onClicked: events() },
    runtime,
    tabs,
    storage,
    identity,
    sidePanel: { open: vi.fn(async () => {}) },
    windows: { getCurrent: async () => ({ id: 3 }) },
    scripting: {
      executeScript: async ({ files }) =>
        state.active === 2
          ? []
          : [
              {
                documentId: 'document',
                result: !files ? false : files.includes('review.js') ? 'Local text' : state.listing,
              },
            ],
    },
  }
  vi.stubGlobal('chrome', chrome)
  vi.stubGlobal('fetch', async (url, options) => {
    const path = new URL(url).pathname
    const name = path.split('/').at(-1)
    const body = options.body && JSON.parse(options.body)
    state.requests.push({ name, body })
    if (state.drop && name === 'saved-jobs') {
      state.drop = false
      throw new TypeError('offline')
    }
    if (options.method === 'GET' && name === 'saved-jobs') return Response.json(state.readback)
    if (state.failure) return new Response(null, { status: state.failure })
    if (name === 'check')
      return Response.json({
        history: state.history,
        cooldown: { state: 'untracked' },
        filings: state.filings ?? { state: 'none' },
      })
    if (name === 'tailor-reviewed' || name === 'tailor') {
      state.history = state.application ? { application_id: 42 } : { saved_id: bookmark }
      return Response.json(state.application ? { applicationId: 42 } : { savedJobId: bookmark })
    }
    if (name === 'exchange')
      return Response.json({
        access: 'ext_' + 'a'.repeat(64),
        expires_at: new Date(Date.now() + 100000).toISOString(),
      })
    if (name === 'panel') return Response.json({ grantId: state.grant ?? grant })
    if (name === 'apply') return Response.json({ id: 42 })
    return workspaceData(state, name, body, url)
  })
  startWorker()
  return { state, ...chrome }
}
function workspaceData(state, name, body, url) {
  if (name === 'verify_chrome_panel')
    return Response.json(state.allowed && body.p_grant === grant && body.p_owner === owner)
  const rows = {
    user: { id: owner },
    resume_versions: [version],
    applications: [{ id: 42, company_name: 'Studio', job_title: 'Designer' }],
    application_resume_versions: [{ application_id: 42, resume_version_id: version.id }],
    career_libraries: [],
  }
  if (Object.hasOwn(rows, name)) return Response.json(rows[name])
  if (name === 'resume_events')
    return Response.json(new URL(url).searchParams.has('id') ? state.event : [state.event])
  if (name === 'confirm_original_event') {
    state.receipt = {
      event_id: body.p_event,
      confirmed_file_event: body.p_event,
      resume_version_id: body.p_version,
    }
    return Response.json(body.p_event)
  }
  if (name === 'resume_confirmations' && state.receipt) return Response.json([state.receipt])
  if (name === 'resume_confirmations')
    return Response.json(state.confirmed ? [{ resume_version_id: version.id }] : [])
  return Response.json({ id: bookmark })
}
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  history.replaceState(null, '', '/')
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})
const click = async (name) => {
  const button = await screen.findByRole('button', { name })
  await waitFor(() => expect(button).toBeEnabled())
  await userEvent.click(button)
}
async function openPanel() {
  const fixture = browser()
  render(createElement(JobReview))
  await screen.findByText(listing.title)
  return fixture
}
async function openWorkspace() {
  await click('Check job')
  await userEvent.click(screen.getByRole('tab', { name: 'Résumé' }))
  await click('Tailor in ResumeGPT')
  const area = screen.getByLabelText('Review description')
  expect(area).toHaveFocus()
  fireEvent.change(area, { target: { value: 'Approved' } })
  await click('Approve and open ResumeGPT')
  await screen.findByText('Review in ResumeGPT')
}
const props = {
  client: id,
  owner,
  job,
  selected: version,
  versions: [version],
  linked: version.id,
  text: 'Java',
  description: 'Required: Java SQL',
  revision: 0,
  inspect: vi.fn(),
}
const share = async () => {
  await click('Share summary and return to job')
  await waitFor(() => expect(screen.queryByText(/Checking the job and your account/)).toBeNull())
}

//= openspec/changes/add-job-side-panel/specs/job-side-panel/spec.md#requirement-explicit-panel-access
//# The extension SHALL offer an explicitly opened side panel with keyboard-accessible job checks and saving directly from the toolbar.
it('checks, saves, cancels submission by keyboard and records only after confirmation', async () => {
  const { state } = await openPanel()
  await click('Check job')
  expect(document.activeElement.id).toBe('job-checks')
  await click('Save job')
  expect(document.activeElement.id).toBe('saved-state')
  await click('Mark as applied')
  expect(document.activeElement.id).toBe('submission-date')
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(document.activeElement.id).toBe('mark-applied')
  await click('Mark as applied')
  fireEvent.change(document.activeElement, { target: { value: '2024-01-01' } })
  await click('Cancel')
  expect(state.requests.map((x) => x.name)).toEqual(['check', 'check', 'saved-jobs'])
  await click('Mark as applied')
  await click('Confirm I applied')
  expect(state.requests.at(-1).name).toBe('apply')
  expect(screen.getByText('Already applied')).toBeVisible()
  await click('Account')
  await click('Disconnect')
  expect(state.session).toBeUndefined()
  await click('Connect OfferPlus')
  expect(await screen.findByText('OfferPlus connected.')).toBeVisible()
})

it('rejects a stale job, edited identity, revoked session and unapproved description', async () => {
  const { state, tabs, storage } = await openPanel()
  state.history = { possible_id: 5 }
  await click('Check job')
  await waitFor(() => expect(document.activeElement.id).toBe('similar-job'))
  await click('Use this separate posting')
  expect(document.activeElement.id).toBe('resume-title')
  await userEvent.click(screen.getByRole('tab', { name: 'Résumé' }))
  await click('Tailor in ResumeGPT')
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(document.activeElement.id).toBe('begin-review')
  await userEvent.click(screen.getByRole('tab', { name: 'Job' }))
  fireEvent.change(screen.getByLabelText('Employer'), { target: { value: 'New Co' } })
  await click('Confirm this job')
  state.listing = { ...listing, externalId: 'R2' }
  await click('Check job')
  expect(await screen.findByText('Confirm this job')).toBeVisible()
  expect(screen.queryByText(/Req. R1/)).toBeNull()
  state.listing = listing
  await click('Cancel')
  act(() => tabs.onUpdated.emit(1, { status: 'loading' }, { active: true, windowId: 3 }))
  expect(screen.getByRole('button', { name: 'Save job' })).toBeDisabled()
  act(() => storage.onChanged.emit({ session: { newValue: {} } }, 'session'))
  state.failure = 503
  await click('Check job')
  expect(document.getElementById('review-error')).toHaveFocus()
  state.failure = 401
  await click('Check job')
  expect(state.session).toBeUndefined()
  expect(state.requests.every((x) => x.name === 'check')).toBe(true)
})

//= openspec/changes/add-job-side-panel/specs/job-side-panel/spec.md#requirement-consented-workspace-return
//# The panel SHALL accept a summary only from the paired ResumeGPT tab after explicit consent and a fresh grant, owner and opportunity check.
it('opens synchronously, pairs only the correct frame, and rejects failed consent or changed returns', async () => {
  const { state, runtime, action, sidePanel, tabs } = browser()
  action.onClicked.emit({ id: 1, windowId: 3 })
  expect(sidePanel.open).toHaveBeenCalledWith({ tabId: 1 })
  render(createElement(JobReview))
  await openWorkspace()
  expect(state.requests.at(-1).body.reviewed).toBe('Approved')
  const forged = vi.fn()
  runtime.onConnectExternal.emit({ name: 'resume-panel', sender: { tab: { id: 1 } }, postMessage: forged })
  expect(forged).not.toHaveBeenCalled()
  const editor = render(createElement(PanelWorkspace, props))
  state.allowed = false
  await share()
  expect(screen.getByText(/Could not verify this job/)).toBeVisible()
  expect(state.messages.some((x) => x.summary)).toBe(false)
  state.allowed = true
  state.confirmed = true
  await share()
  expect(screen.getByText(/Version only/)).toBeVisible()
  expect(screen.getByText(/Keyword coverage · 50%/)).toBeVisible()
  expect(JSON.stringify(state.messages)).not.toMatch(/Java|SQL|Approved|Local text/)
  await click('Preview résumé')
  expect(document.querySelector('#panel-preview').open).toBe(true)
  await act(async () =>
    editor.rerender(
      createElement(PanelWorkspace, { ...props, selected: undefined, text: 'Draft', linked: null }),
    ),
  )
  expect(screen.queryByText('Working version · Design')).toBeNull()
  await click('Back to job without sharing')
  expect(state.active).toBe(1)
  await click('Switch version')
  await share()
  await click('Requirements and evidence')
  expect(document.querySelector('#panel-evidence').open).toBe(true)
  await share()
  await click('Review submission history')
  await share()
  await userEvent.click(screen.getByRole('tab', { name: 'Résumé' }))
  await click('Tailor in ResumeGPT')
  state.history = { application_id: 43 }
  await share()
  expect(document.getElementById('review-error')).toHaveTextContent('Could not verify')
  act(() => tabs.onRemoved.emit(2))
  expect(screen.getByText(/Panel disconnected/)).toBeVisible()
})

it('keeps a bookmark separate from an application, clears on account change and supports offline preview', async () => {
  const { state, storage } = await openPanel()
  state.application = false
  await openWorkspace()
  render(
    createElement(PanelWorkspace, {
      ...props,
      job: { ...job, applicationId: null, savedJobId: bookmark },
      linked: null,
      description: '',
    }),
  )
  await share()
  expect(screen.getByText('No version linked')).toBeVisible()
  expect(screen.getByText('No confirmation')).toBeVisible()
  expect(screen.queryByText('Review submission history')).toBeNull()
  act(() => storage.onChanged.emit({ session: { newValue: null } }, 'session'))
  expect(screen.queryByText('Working version')).toBeNull()
  expect(screen.queryByText('No confirmation')).toBeNull()
  cleanup()
  state.offline = true
  state.session = undefined
  render(createElement(JobReview))
  expect(await screen.findByText('Offline preview')).toBeVisible()
  expect(screen.getByText('Save job')).toBeDisabled()
})

function Versions() {
  const [confirmedId, setConfirmedId] = useState(null)
  const [draft, select] = useState({ text: 'Unsaved', id: null })
  return createElement(ResumeVersions, {
    job,
    userId: owner,
    resumeText: draft.text,
    selectedVersionId: draft.id,
    targetApplicationId: 42,
    jobDescription: 'Required: Java',
    dirty: !draft.id,
    confirmedId,
    onFileConfirmed: setConfirmedId,
    onSelect: (text, id) => select({ text, id }),
  })
}

it('keeps unsaved text, verifies the exact event and inspects it in the mounted history', async () => {
  const { state } = await openPanel()
  await openWorkspace()
  vi.stubEnv('NEXT_PUBLIC_CHROME_REDIRECTS', 'https://' + id + '.chromiumapp.org/offerplus')
  history.replaceState(null, '', '/resumegpt?applicationId=42&panel=' + id)
  const bytes = Buffer.from('%PDF-1.4 original endobj %%EOF')
  state.event = {
    user_id: owner,
    id: crypto.randomUUID(),
    application_id: 42,
    kind: 'employer',
    method: 'Portal',
    version_id: version.id,
    version_name: version.name,
    employer: 'Studio',
    role: 'Designer',
    occurred_on: '2025-01-02',
    file_name: 'Original.pdf',
    document: String.raw`\x` + bytes.toString('hex'),
    checksum: createHash('sha256').update(bytes).digest('hex'),
  }
  vi.spyOn(supabase.auth, 'getUser').mockResolvedValue({ data: { user: { id: owner } } })
  vi.stubGlobal('confirm', () => true)
  render(createElement(Versions))
  const selector = await screen.findByLabelText('Load a saved resume')
  await waitFor(() => expect(selector).toBeEnabled())
  const choose = () => userEvent.selectOptions(selector, version.id)
  await choose()
  await click(/Restore unsaved draft/)
  expect(screen.getByText('Unsaved')).toBeInTheDocument()
  await choose()
  await click(/Submission history and exports/)
  await click(/Confirm I submitted this file/)
  expect(await screen.findByText(/Confirmed sent file · Original.pdf/)).toBeVisible()
  expect(screen.queryByText(/Confirm I submitted this file/)).toBeNull()
  await share()
  expect(await screen.findByText(/Design · 2025-01-02/)).toBeVisible()
  await click('Inspect confirmed file')
  await waitFor(() => expect(document.activeElement.id).toBe('event-' + state.event.id))
  expect(JSON.stringify(state.messages)).not.toMatch(/Original.pdf|Unsaved|Java/)
})

it('invalidates a changed document, a stale pairing, or an account without summary consent', async () => {
  const { state, tabs, runtime } = await openPanel()
  await openWorkspace()
  render(createElement(PanelWorkspace, props))
  await share()
  await click('Preview résumé')
  act(() => tabs.onUpdated.emit(1, { url: 'https://jobs.example.test/R2' }, { active: false, windowId: 3 }))
  expect(screen.queryByText('Working version · Design')).toBeNull()
  state.listing = { ...listing, externalId: 'R2' }
  await click('Back to job without sharing')
  expect(screen.getByRole('alert')).toHaveTextContent('requisition')
  act(() => tabs.onActivated.emit({ tabId: 1, windowId: 3 }))
  expect(await screen.findByText('Confirm this job')).toBeVisible()
  expect(await screen.findByText(/Panel disconnected/)).toBeVisible()
  const stale = await runtime.sendMessage({ type: 'panelGrant', connection: 'old' })
  expect(stale.error).toMatch(/Account changed/)
})

it('fails closed on a conflicting target, a grant error or a disconnected workspace', async () => {
  const { state } = await openPanel()
  await click('Check job')
  await userEvent.click(screen.getByRole('tab', { name: 'Résumé' }))
  await click('Tailor in ResumeGPT')
  state.failure = 409
  await click('Approve and open ResumeGPT')
  expect(document.getElementById('review-error')).toHaveTextContent('Job changed')
  state.failure = 0
  await userEvent.click(screen.getByRole('tab', { name: 'Job' }))
  await click('Refresh checks')
  await userEvent.click(screen.getByRole('tab', { name: 'Résumé' }))
  await click('Tailor in ResumeGPT')
  await click('Approve and open ResumeGPT')
  render(createElement(PanelWorkspace, props))
  state.failure = 403
  await share()
  expect(state.messages.some((msg) => msg.summary)).toBe(false)
  act(() => state.port.onDisconnect.emit())
  expect(await screen.findByText(/Panel disconnected/)).toBeVisible()
})

it('requires another decision after form replacement and withholds recovery on conflicting evidence', async () => {
  const { state, scripting, tabs } = browser()
  const link = 'https://sample.wd5.myworkdayjobs.com/Careers/job/Designer_R42'
  state.listing = { ...listing, platform: 'Workday', link, externalId: 'R42' }
  const execute = scripting.executeScript
  let formId = 'first'
  scripting.executeScript = async (request) => request.args?.[0]?.probe
    ? [{ result: formId }]
    : execute(request)
  render(createElement(JobReview))
  await screen.findByText(listing.title)
  vi.useFakeTimers()
  try {
    const update = () => act(async () => {
      tabs.onUpdated.emit(1, { url: link + '/apply' }, { active: true, windowId: 3 })
    })
    const advance = (ms) => act(() => vi.advanceTimersByTimeAsync(ms))
    state.listing = { ...state.listing, title: '', company: '', externalId: '', waiting: true, formRequisition: 'R42' }
    await update()
    await advance(5000)
    expect(screen.getByRole('alert')).toHaveTextContent('Designer · Studio · R42')
    fireEvent.click(screen.getByText('Try again'))
    await advance(5000)
    fireEvent.click(screen.getByText('Use this job'))
    expect(screen.getByText('Review autofill')).toBeEnabled()
    formId = 'replacement'
    await advance(350)
    expect(screen.queryByText('Review autofill')).toBeNull()
    await advance(5000)
    expect(screen.getByText('Use this job')).toBeEnabled()
    state.listing = { ...state.listing, formRequisition: undefined }
    await update()
    expect(screen.queryByText('Use this job')).toBeNull()
    expect(screen.queryByText('Confirm this job')).toBeNull()
    expect(screen.getByText('Check job')).toBeDisabled()
    expect(screen.getByText('Save job')).toBeDisabled()
    state.listing = { ...state.listing, formRequisition: 'R43', link: link.replace('R42', 'R43') }
    await update()
    fireEvent.change(screen.getByLabelText('Job title'), { target: { value: 'Other role' } })
    fireEvent.change(screen.getByLabelText('Employer'), { target: { value: 'Other employer' } })
    fireEvent.click(screen.getByText('Confirm this job'))
    expect(screen.getByText('Workday · Req. R43')).toBeVisible()
    expect(screen.getByText('Review autofill')).toBeEnabled()
    expect(state.requests).toEqual([])
  } finally {
    vi.useRealTimers()
  }
})

//= openspec/changes/add-job-side-panel/specs/job-side-panel/spec.md#requirement-scoped-job-review
//# The panel SHALL suspend stale job actions across tab, document or account changes until the user reviews the active job.
it('keeps the original recovery deadline through query churn and rejects a late reply after switching tabs', async () => {
  const { state, runtime, scripting, tabs } = await openPanel()
  vi.useFakeTimers()
  try {
    const url = 'https://sample.wd5.myworkdayjobs.com/Careers/job/Designer_R42'
    state.listing = {
      link: url, platform: 'Workday', externalId: '', formRequisition: 'R42',
      title: '', company: '', sponsorship: '', waiting: true,
    }
    const execute = scripting.executeScript
    scripting.executeScript = async (request) => request.args?.[0]?.probe
      ? [{ result: 'form-' + state.active }]
      : execute(request)
    const navigate = async () => act(async () => {
      tabs.onUpdated.emit(1, { url: state.listing.link }, { active: true, windowId: 3 })
    })
    const advance = (ms) => act(() => vi.advanceTimersByTimeAsync(ms))
    await navigate()
    await advance(4000)
    state.listing = { ...state.listing, link: url + '?id=R42' }
    await navigate()
    await advance(800)
    const send = runtime.sendMessage
    let release
    runtime.sendMessage = async (message) => {
      const reply = await send(message)
      if (message.type === 'capture' && state.active === 1)
        await new Promise((resolve) => { release = resolve })
      return reply
    }
    state.listing = { ...listing, title: 'Superseded role' }
    await navigate()
    expect(release).toBeTypeOf('function')
    await advance(199)
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    await advance(1)
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled()
    expect(screen.queryByText('Use this job')).toBeNull()
    state.active = 3
    state.listing = {
      link: url.replace('R42', 'R43'), platform: 'Workday', externalId: '', formRequisition: 'R43',
      title: '', company: '', sponsorship: '', waiting: true,
    }
    await act(async () => tabs.onActivated.emit({ tabId: 3, windowId: 3 }))
    await advance(5000)
    const prompt = screen.getByRole('heading', { name: 'Enter job details' })
    expect(prompt).toHaveFocus()
    fireEvent.change(screen.getByLabelText('Employer'), { target: { value: 'Current employer' } })
    await act(async () => release())
    expect(prompt).toBeVisible()
    expect(screen.getByLabelText('Employer')).toHaveValue('Current employer')
    expect(screen.queryByText('Superseded role')).toBeNull()
    expect(state.requests).toEqual([])
  } finally {
    vi.useRealTimers()
  }
})

//= openspec/changes/unify-chrome-panel/specs/panel-session/spec.md#requirement-upgrade-recovery
//# The panel SHALL prompt previous installations to reconnect and retain the verified section after connecting.
it('recovers once after update and stays in the selected section', async () => {
  const { state, runtime } = browser()
  state.session = undefined
  runtime.onInstalled.emit({ reason: 'update', previousVersion: '0.1.0' })
  render(createElement(JobReview))
  await screen.findByText('Reconnect OfferPlus to keep saving jobs.')
  expect(screen.getByRole('button', { name: 'Save job' })).toBeDisabled()
  const tab = screen.getByRole('tab', { name: 'Résumé' })
  await userEvent.click(tab)
  await click('Reconnect')
  expect(await screen.findByText('OfferPlus connected.')).toBeVisible()
  expect(state.reconnect).toBe(false)
  expect(screen.queryByText('Reconnect')).toBeNull()
  expect(tab).toHaveAttribute('aria-selected', 'true')
})

it('moves between sections by keyboard and restores focus on Escape from Account', async () => {
  const { state } = await openPanel()
  const tab = (name) => screen.getByRole('tab', { name })
  await userEvent.click(tab('Job'))
  await userEvent.keyboard('{ArrowLeft}')
  expect(tab('Autofill')).toHaveFocus()
  expect(screen.getByText('Open an application form to autofill.')).toBeVisible()
  await userEvent.keyboard('{Home}{ArrowRight}{ArrowDown}')
  expect(tab('Résumé')).toHaveFocus()
  await userEvent.keyboard('{End}')
  expect(tab('Autofill')).toHaveAttribute('aria-selected', 'true')
  await click('Account')
  await userEvent.keyboard('{Tab}')
  expect(screen.getByRole('link', { name: /Saved jobs/ })).toHaveFocus()
  await userEvent.keyboard('{Escape}')
  expect(screen.getByRole('button', { name: 'Account' })).toHaveFocus()
  expect(screen.queryByText('Disconnect')).toBeNull()
  expect(state.requests).toEqual([])
})

it('directs signed-out users to consent without authorizing on their behalf', async () => {
  const { state, runtime } = browser()
  state.session = undefined
  runtime.onInstalled.emit({ reason: 'install' })
  render(createElement(JobReview))
  await screen.findByText(listing.title)
  expect(screen.getByRole('button', { name: 'Connect' })).toHaveAccessibleDescription(/connection details/)
  await click('Connect')
  expect(screen.getByRole('button', { name: 'Connect OfferPlus' })).toHaveFocus()
  expect(state.requests).toEqual([])
  expect(screen.queryByText('Reconnect')).toBeNull()
})

it('ignores unrelated signals and fails closed across navigation and a renewed toolbar grant', async () => {
  const { action, sidePanel, runtime, scripting, tabs, storage, state } = await openPanel()
  const read = vi.spyOn(scripting, 'executeScript')
  const message = { type: 'toolbar', windowId: 3, tabId: 1 }
  const launch = (m = message, sender = id) => runtime.onMessage.emit(m, { id: sender }, vi.fn())
  act(() => {
    action.onClicked.emit({ windowId: 3 })
    tabs.onUpdated.emit(5, { url: 'https://other.test/' }, { windowId: 4, active: true })
    tabs.onActivated.emit({ tabId: 2, windowId: 4 })
    tabs.onUpdated.emit(2, { status: 'loading' }, { windowId: 3, active: false })
    tabs.onUpdated.emit(1, { title: 'Updated' }, { windowId: 3, active: true })
    tabs.onRemoved.emit(2)
    storage.onChanged.emit({ session: {} }, 'local')
    launch({ ...message, windowId: 4 })
    launch(message, 'foreign')
  })
  expect(sidePanel.open).not.toHaveBeenCalled()
  expect(read).not.toHaveBeenCalled()
  const update = (change) =>
    act(() => {
      tabs.onUpdated.emit(1, change, { windowId: 3, active: true })
    })
  update({ status: 'loading' })
  expect(screen.queryByText(listing.title)).toBeNull()
  expect(screen.getByRole('button', { name: 'Save job' })).toBeDisabled()
  read.mockRejectedValueOnce(new Error('Cannot access contents'))
  update({ status: 'complete' })
  expect(
    await screen.findByText(/Click the OfferPlus icon|can’t read|Session expired/, {
      selector: '#review-error',
    }),
  ).toHaveTextContent('Click the OfferPlus icon')
  read.mockRejectedValueOnce(new Error('Cannot access contents'))
  act(() => {
    launch()
  })
  expect(
    await screen.findByText(/Click the OfferPlus icon|can’t read|Session expired/, {
      selector: '#review-error',
    }),
  ).toHaveTextContent('can’t read')
  act(() => {
    launch()
  })
  expect(await screen.findByText(listing.title)).toBeVisible()
  act(() => {
    launch({ ...message, tabId: 9 })
  })
  expect(
    await screen.findByText(/Click the OfferPlus icon|can’t read|Session expired/, {
      selector: '#review-error',
    }),
  ).toHaveTextContent('can’t read')
  expect(state.requests).toEqual([])
})

it('avoids script injection on browser surfaces even if the URL is available', async () => {
  const { tabs, scripting, runtime } = browser()
  const read = vi.spyOn(scripting, 'executeScript')
  for (const url of [
    'chrome://settings',
    'chrome-extension://other/page',
    'https://chromewebstore.google.com/detail/x',
  ]) {
    tabs.query = async () => [{ id: 1, url, windowId: 3 }]
    expect((await runtime.sendMessage({ type: 'capture' })).error).toMatch(/can’t read/)
  }
  expect(read).not.toHaveBeenCalled()
})

async function expiringPanel() {
  vi.useFakeTimers()
  const fixture = browser()
  fixture.state.session.expires_at = new Date(Date.now() + 400).toISOString()
  await act(async () => { render(createElement(JobReview)) })
  expect(screen.getByText('Account')).toBeVisible()
  return fixture
}

// Resolve the real operation, but defer delivery to the panel until after a context change.
function holdReply(target, method) {
  const read = target[method]
  const gate = Promise.withResolvers()
  let pending = false
  vi.spyOn(target, method).mockImplementationOnce(async (...args) => {
    const result = await read(...args)
    pending = true
    await gate.promise
    return result
  })
  return async () => {
    expect(pending).toBe(true)
    await act(async () => { gate.resolve() })
  }
}

const advanceClock = (ms) => act(() => vi.advanceTimersByTimeAsync(ms))
function expectExpired(state) {
  expect(document.querySelector('#review-error')).toHaveTextContent('Session expired. Connect OfferPlus again.')
  expect(screen.queryByText('Account')).toBeNull()
  expect(screen.getByRole('button', { name: 'Check job' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Save job' })).toBeDisabled()
  expect(state.session).toBeUndefined()
}

//= openspec/changes/add-job-side-panel/specs/job-side-panel/spec.md#requirement-scoped-job-review
//# The panel SHALL suspend stale job actions across tab, document or account changes until the user reviews the active job.
it('clears access when the session expires while the panel is open', async () => {
  const { state, storage } = await expiringPanel()
  const oldValue = state.session
  // The elapsed timer can wake a millisecond before the wall clock reaches expires_at.
  vi.setSystemTime(Date.now() - 1)
  await advanceClock(400)
  expect(screen.getByRole('button', { name: 'Check job' })).toBeEnabled()
  expect(state.session).toBe(oldValue)
  await advanceClock(1)
  expectExpired(state)
  // Chrome also announces the worker's removal of the expired session.
  await act(async () => { storage.onChanged.emit({ session: { oldValue } }, 'session') })
  expectExpired(state)
  expect(state.requests).toEqual([])
})

it.each(['Check job', 'Save job', 'pageshow', 'timer'])('expires on resume before %s can use stale access', async (action) => {
  const { state, runtime } = await expiringPanel()
  const messages = vi.spyOn(runtime, 'sendMessage')
  vi.setSystemTime(Date.now() + 30000)
  if (action === 'timer') await advanceClock(400)
  else if (action === 'pageshow') await act(async () => { window.dispatchEvent(new Event('pageshow')) })
  else await act(async () => { fireEvent.click(screen.getByText(action)) })
  expect(messages.mock.calls.map(([m]) => m.type)).toEqual(['capture'])
  expectExpired(state)
  expect(state.requests).toEqual([])
})

it.each(['Check job', 'Save job'])('rejects %s when access expires during worker verification', async (action) => {
  const { state, tabs } = await expiringPanel()
  const query = tabs.query
  vi.spyOn(tabs, 'query').mockImplementationOnce(query).mockImplementationOnce(() => {
    // The final active-tab lookup completes after the worker read the session.
    vi.setSystemTime(Date.now() + 400)
    return query()
  })
  await act(async () => { fireEvent.click(screen.getByText(action)) })
  expect(state.requests).toEqual([])
  expectExpired(state)
})

it.each([
  ['success', false], ['failure', false], ['success', true], ['failure', true],
])('discards a late check %s after expiry, reconnected %s', async (result, reconnect) => {
  const fixture = await expiringPanel()
  const { state, runtime } = fixture
  if (result === 'failure') state.failure = 503
  const release = holdReply(runtime, 'sendMessage')
  await act(async () => { fireEvent.click(screen.getByText('Check job')) })
  await advanceClock(400)
  expectExpired(state)
  const fresh = reconnect && await renew(fixture)
  await release()
  if (fresh) {
    expect(state.session).toBe(fresh)
    expect(screen.getByText('Check job')).toBeEnabled()
    expect(document.querySelector('#review-error')).toBeNull()
  } else expectExpired(state)
  expect(screen.queryByText('Refresh checks')).toBeNull()
  expect(state.requests.map((r) => r.name)).toEqual(['check'])
})

async function renew({ state, storage }, identity = 'renewed') {
  const session = { identity, access: 'fresh', expires_at: new Date(Date.now() + 60000).toISOString() }
  state.session = session
  await act(async () => { storage.onChanged.emit({ session: { newValue: session } }, 'session') })
  return session
}

it.each(['storage', 'capture'])('retains a renewed session after an old %s reply', async (kind) => {
  const fixture = await expiringPanel()
  const { runtime, state, storage } = fixture
  const oldValue = state.session
  const release = kind === 'storage' ? holdReply(storage.session, 'get') : holdReply(runtime, 'sendMessage')
  await advanceClock(400)
  expect(document.querySelector('#review-error')).toHaveTextContent('Session expired')
  const fresh = await renew(fixture)
  await release()
  expect(screen.getByText('Check job')).toBeEnabled()
  expect(document.querySelector('#review-error')).toBeNull()
  await act(async () => { storage.onChanged.emit({ session: { oldValue } }, 'session') })
  expect(state.session).toBe(fresh)
  expect(screen.getByText('Account')).toBeVisible()
  expect(screen.getByText('Check job')).toBeEnabled()
  expect(document.querySelector('#review-error')).toBeNull()
  expect(state.requests).toEqual([])
})

it('cancels the old expiry timer when a session is renewed before expiry', async () => {
  const fixture = await expiringPanel()
  await advanceClock(399)
  const fresh = await renew(fixture)
  const messages = vi.spyOn(fixture.runtime, 'sendMessage')
  await advanceClock(1)
  expect(messages).not.toHaveBeenCalled()
  expect(fixture.state.session).toBe(fresh)
  expect(screen.getByText('Check job')).toBeEnabled()
})

async function expiringForm(expireOnRead = false) {
  const fixture = await expiringPanel()
  const { scripting, tabs } = fixture
  const writes = []
  const execute = scripting.executeScript
  scripting.executeScript = async (request) => {
    const operation = request.args?.[0]
    if (operation?.probe) return [{ result: true }]
    if (!operation?.token) return execute(request)
    if (operation.answers) writes.push(operation.answers)
    if (expireOnRead) vi.setSystemTime(Date.now() + 400)
    const result = operation.answers ? ['Changed', 'Skipped'] : [
      { label: 'Phone', source: 'contactData.phoneNumber' },
      { label: 'Email', source: 'contactData.email', existing: true },
    ]
    return [{ frameId: 0, documentId: 'document', result }]
  }
  await act(async () => { tabs.onUpdated.emit(1, { status: 'complete' }, { active: true, windowId: 3 }) })
  return { ...fixture, writes }
}

async function selectProfileFile(filename) {
  const file = new File(['{"contactData":{"phoneNumber":"5550100","email":"sample@example.test"}}'], filename)
  await act(async () => { fireEvent.change(screen.getByLabelText('Profile JSON'), { target: { files: [file] } }) })
}

async function propose(filename) {
  fireEvent.click(screen.getByText('Review autofill'))
  await selectProfileFile(filename)
  expect(screen.getByText('Proposed answers')).toBeVisible()
  expect(screen.getByText('Fill selected (1)')).toBeEnabled()
}

it('discards a form read delivered at expiry before cleanup', async () => {
  const { writes } = await expiringForm(true)
  fireEvent.click(screen.getByText('Review autofill'))
  await selectProfileFile('old.json')
  expect(screen.queryByText('Proposed answers')).toBeNull()
  expect(screen.queryByText('Fill selected (1)')).toBeNull()
  expect(writes).toEqual([])
})

it.each(['Review autofill', 'Profile JSON', 'Fill selected (1)'])('blocks %s at expiry before timers run', async (action) => {
  const { state, writes, runtime } = await expiringForm()
  if (action.includes('Fill')) await propose('old.json')
  if (action === 'Profile JSON') fireEvent.click(screen.getByText('Review autofill'))
  const sent = state.requests.length
  const messages = vi.spyOn(runtime, 'sendMessage')
  vi.setSystemTime(Date.now() + 400)
  if (action === 'Profile JSON') await selectProfileFile('old.json')
  else await act(async () => { fireEvent.click(screen.getByText(action)) })
  expect(messages.mock.calls.map(([m]) => m.type)).toEqual(['capture'])
  expect(screen.queryByLabelText('Profile JSON')).toBeNull()
  expect(screen.queryByText('Proposed answers')).toBeNull()
  expect(state.session).toBeUndefined()
  expect(state.requests).toHaveLength(sent)
  expect(writes).toEqual([])
})

//= openspec/changes/add-reviewed-autofill/specs/reviewed-autofill/spec.md#requirement-bound-approval
//# The extension SHALL require fresh approval after a change of active tab, document, job, form, reviewed answer, grant or account.
it.each(['review', 'Fill'])('requires fresh review after expiry during %s and rejects late approval', async (stage) => {
  const fixture = await expiringForm()
  const { state, runtime, writes } = fixture
  await propose('old.json')
  const release = stage === 'Fill' && holdReply(runtime, 'sendMessage')
  if (release) await act(async () => { fireEvent.click(screen.getByText('Fill selected (1)')) })
  await advanceClock(400)
  expect(state.session).toBeUndefined()
  expect(document.querySelector('#review-error')).toHaveTextContent('Session expired')
  expect(screen.queryByText('Proposed answers')).toBeNull()
  expect(screen.queryByText('Fill selected (1)')).toBeNull()
  const fresh = await renew(fixture, stage === 'Fill' ? 'first' : 'another')
  if (release) await release()
  expect(state.session).toBe(fresh)
  expect(screen.getByText('Review autofill')).toBeEnabled()
  expect(screen.queryByText('Proposed answers')).toBeNull()
  expect(screen.queryByText('old.json')).toBeNull()
  expect(writes).toEqual([])
  await propose('new.json')
  await act(async () => { fireEvent.click(screen.getByText('Fill selected (1)')) })
  expect(writes).toEqual([[{ index: 0, value: '5550100', replace: false }]])
})

it('moves from a lost control to the new heading or one polite access notice and keeps focus on surviving tabs', async () => {
  const { state, tabs } = await openPanel()
  expect(document.activeElement.id).toBe('panel-heading')
  const activate = (tabId) =>
    act(() => {
      state.active = tabId
      tabs.onActivated.emit({ tabId, windowId: 3 })
    })
  screen.getByLabelText('Employer').focus()
  activate(2)
  await waitFor(() => expect(document.activeElement.id).toBe('review-error'))
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByRole('status')).toHaveTextContent(/can’t read/)
  activate(1)
  await waitFor(() => expect(document.activeElement.id).toBe('job-title'))
  const tab = screen.getByRole('tab', { name: 'Job' })
  await userEvent.click(tab)
  activate(2)
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/can’t read/))
  expect(tab).toHaveFocus()
})
for (const outcome of [
  'committed',
  'older',
  'absent',
  'incomplete',
  'unavailable',
  'different job',
  'account changed',
  'tab changed',
]) {
  it('verifies a lost save with corrected employer before retry when ' + outcome, async () => {
    const { state } = await openPanel()
    fireEvent.change(screen.getByLabelText('Employer'), { target: { value: 'New Co' } })
    await click('Confirm this job')
    state.drop = true
    await click('Save job')
    expect(await screen.findByText(/Connection lost/, { selector: '#review-error' })).toBeVisible()
    state.history = { saved_id: outcome === 'absent' ? null : bookmark }
    state.readback = [
      {
        id: bookmark,
        job_title: listing.title,
        company_name: outcome === 'older' ? listing.company : 'New Co',
        job_url: listing.link,
      },
    ]
    if (outcome === 'incomplete') state.readback = []
    if (outcome === 'unavailable') state.history = { state: 'unavailable' }
    if (outcome === 'different job') state.readback[0].job_url = 'https://jobs.example.test/other'
    const original = globalThis.fetch
    vi.stubGlobal('fetch', async (url, init) => {
      const result = await original(url, init)
      if (outcome === 'account changed')
        state.session = { ...state.session, identity: 'other', access: 'new' }
      if (outcome === 'tab changed') state.active = 2
      return result
    })
    await click('Save job')
    const writes = state.requests.filter((r) => r.name === 'saved-jobs' && r.body)
    if (['committed', 'older', 'absent'].includes(outcome)) {
      expect(await screen.findByText('Saved ✓')).toBeVisible()
      expect(screen.getByLabelText('Employer')).toHaveValue('New Co')
    } else {
      expect(screen.queryByText('Saved ✓')).toBeNull()
    }
    expect(writes.length).toBe(['older', 'absent'].includes(outcome) ? 2 : 1)
    expect(writes.at(-1).body.company).toBe('New Co')
  })
}

it('compares only visible listings, including amended headings and removed schema', () => {
  const capture = vi.fn(() => listing)
  vi.stubGlobal('offerPlusCapture', capture)
  expect(postingChanged(listing)).toBe(false)
  expect(postingChanged({ ...listing, title: 'Previous' })).toBe(true)
  capture.mockReturnValue(null)
  expect(postingChanged(listing)).toBe(true)
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  expect(postingChanged(listing)).toBe(false)
  expect(capture).toHaveBeenCalledTimes(3)
})

it('keeps corrections focused until the visible posting actually changes', async () => {
  const { state, scripting } = await openPanel()
  const execute = scripting.executeScript
  let changed = false
  let reads = 0
  scripting.executeScript = async (request) => {
    if (request.func !== postingChanged) {
      // A real capture crosses the worker boundary after the old inputs unmount.
      await new Promise((resolve) => setTimeout(resolve, 30))
      return execute(request)
    }
    reads++
    return [{ result: changed }]
  }
  const title = screen.getByLabelText('Job title')
  title.focus()
  fireEvent.change(title, { target: { value: 'My edit' } })
  await waitFor(() => expect(reads).toBeGreaterThan(0))
  expect(title).toHaveFocus()
  expect(title).toHaveValue('My edit')
  state.listing = { ...listing, externalId: 'R5', title: 'Fresh role' }
  changed = true
  await screen.findByText('Fresh role')
  expect(screen.getByLabelText('Job title')).toHaveValue('Fresh role')
  expect(document.activeElement.id).toBe('job-title')
  expect(state.requests).toEqual([])
})

it('uses section letters only on tabs and never intercepts modified browser keys', async () => {
  await openPanel()
  const tab = (name) => screen.getByRole('tab', { name })
  await userEvent.click(tab('Job'))
  fireEvent.keyDown(tab('Job'), { key: 'r', ctrlKey: true })
  expect(tab('Job')).toHaveFocus()
  expect(screen.getByRole('tablist')).toHaveAccessibleDescription(/Click the section.*press F6.*visible outline.*J, R or A.*do not type/)
  await userEvent.keyboard('r')
  expect(tab('Résumé')).toHaveFocus()
  await userEvent.keyboard('a')
  expect(tab('Autofill')).toHaveFocus()
  await userEvent.keyboard('j')
  expect(tab('Job')).toHaveFocus()
})

//= openspec/changes/unify-chrome-panel/specs/panel-session/spec.md#requirement-toolbar-access
//# The toolbar action SHALL open or refresh the side panel for the clicked tab without additional site permissions.
it('blocks an old capture even when the user refreshes, then reviews the rendered listing', async () => {
  const { state, runtime, tabs } = await openPanel()
  const next = { ...listing, link: listing.link + '2', externalId: 'R12', title: 'Engineer' }
  state.listing = { ...next, waiting: true, title: '', company: '', externalId: '' }
  const update = () => act(() => {
    tabs.onUpdated.emit(1, { url: next.link }, { active: true, windowId: 3 })
  })
  update()
  await screen.findByText(/Waiting for updated job details/)
  expect(screen.queryByText('Confirm this job')).toBeNull()
  expect(screen.getByRole('button', { name: 'Check job' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Save job' })).toBeDisabled()
  const { value } = await runtime.sendMessage({ type: 'capture' })
  for (const type of ['save', 'check']) {
    const result = await runtime.sendMessage({ type, key: value.key, job: { ...listing, link: next.link } })
    expect(result.error).toMatch(/Listing changed/)
  }
  expect(state.requests).toEqual([])
  state.listing = next
  update()
  await screen.findByText(next.title)
  await click('Confirm this job')
  await click('Check job')
  expect(state.requests[0].body).toMatchObject({ title: next.title, link: next.link })
})

//= openspec/changes/unify-chrome-panel/specs/panel-session/spec.md#requirement-upgrade-recovery
//# The panel SHALL prompt previous installations to reconnect and retain the verified section after connecting.
it('keeps uncertainty local to a session and listing until an explicit retry', async () => {
  const { state, tabs, storage } = await openPanel()
  expect(screen.getByText(/press F6/)).toBeVisible()
  const activate = (id) => act(() => {
    state.active = id
    tabs.onActivated.emit({ tabId: id, windowId: 3 })
  })
  const lose = async () => {
    state.drop = true
    await click('Save job')
    await screen.findByText(/Connection lost/, { selector: '#review-error' })
  }
  await lose()
  activate(2)
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/can’t read/))
  state.listing = { ...listing, externalId: 'R2', title: 'Another role' }
  activate(1)
  await screen.findByText('Another role')
  expect(screen.queryByText(/Save unconfirmed/)).toBeNull()
  state.listing = listing
  activate(1)
  await screen.findByText(/Save unconfirmed/)
  expect(state.requests).toHaveLength(2)
  state.history = { saved_id: bookmark }
  state.readback = [{ id: bookmark, job_title: listing.title, company_name: listing.company, job_url: listing.link }]
  await click('Check job')
  expect(screen.queryByText('Saved ✓')).toBeNull()
  await click('Save job')
  await screen.findByText('Saved ✓')
  expect(state.requests.filter((r) => r.name === 'saved-jobs' && r.body)).toHaveLength(1)

  activate(1)
  await waitFor(() => expect(screen.queryByText('Saved ✓')).toBeNull())
  await lose()
  state.session = { ...state.session, access: 'another', identity: 'second' }
  act(() => { storage.onChanged.emit({ session: {} }, 'session') })
  await screen.findByText(listing.title)
  expect(screen.queryByText(/Save unconfirmed|Connection lost|Saved ✓/)).toBeNull()
  state.history = { saved_id: null }
  const count = state.requests.length
  await click('Save job')
  await screen.findByText('Saved ✓')
  state.requests.slice(count).forEach((request) => expect(request.body).toBeDefined())
  expect(state.requests.slice(count)).toEqual([expect.objectContaining({ name: 'check' }), expect.objectContaining({ name: 'saved-jobs', body: expect.any(Object) })])
})

//= openspec/changes/unify-chrome-panel/specs/panel-session/spec.md#requirement-coherent-posting
//# The extension SHALL reject partial listing transitions and verify the current account bookmark against the reviewed posting before reporting a history match or recording an application.
for (const action of ['Check job', 'Save job', 'Confirm I applied']) {
  it('rejects a reused URL before ' + action + ' without repeating a write', async () => {
    const { state } = await openPanel()
    state.history = { saved_id: bookmark }
    if (action === 'Confirm I applied') {
      await click('Check job')
      await screen.findByText('Saved ✓')
      await click('Mark as applied')
    }
    state.readback[0].company_name = 'Different employer'
    await click(action)
    await screen.findByText(/Bookmark mismatch/, { selector: '#review-error' })
    expect(screen.queryByText(/Saved ✓|Mark as applied|Different employer/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Save job' })).toBeDisabled()
    expect(state.requests.filter((r) => r.name !== 'check' && r.body)).toEqual([])
  })
}

it('discards a matching private readback that arrives after the listing changes', async () => {
  const { state, runtime } = await openPanel()
  const { key } = (await runtime.sendMessage({ type: 'capture' })).value
  state.history = { saved_id: bookmark }
  const original = globalThis.fetch
  vi.stubGlobal('fetch', async (url, init) => {
    const result = await original(url, init)
    if (init.method === 'GET') state.listing = { ...listing, waiting: true }
    return result
  })
  const reply = await runtime.sendMessage({ type: 'check', key, job: listing })
  expect(reply.error).toMatch(/Listing changed/)
  expect(reply.value).toBeUndefined()
  expect(state.requests.map((r) => r.name)).toEqual(['check', 'saved-jobs'])
})

it('keeps unrelated bookmarks private and avoids a repeat write on a matching Save', async () => {
  const { state, runtime } = await openPanel()
  state.history = { saved_id: bookmark }
  state.readback.push({ id: crypto.randomUUID(), job_url: 'https://other.test/', company_name: 'Private' })
  const { key } = (await runtime.sendMessage({ type: 'capture' })).value
  const response = await runtime.sendMessage({ type: 'save', key, job: listing })
  expect(response.value).toEqual({ id: bookmark })
  expect(state.requests.map((r) => r.name)).toEqual(['check', 'saved-jobs'])
  expect(state.requests.at(-1).body).toBeUndefined()
})

it('never accepts missing, conflicting or ambiguous bookmark evidence', async () => {
  const { state, runtime } = await openPanel()
  const { key } = (await runtime.sendMessage({ type: 'capture' })).value
  const [row] = state.readback
  for (const rows of [null, [], [row, row], [{ ...row, id: 'another' }], [{ ...row, job_title: '' }]]) {
    state.history = { saved_id: bookmark }
    state.readback = rows
    const reply = await runtime.sendMessage({ type: 'check', key, job: listing })
    expect(reply.error).toMatch(/Bookmark mismatch/)
    expect(reply.value).toBeUndefined()
  }
  for (const history of [{ saved_id: '' }, { state: 'unavailable', saved_id: bookmark }, null]) {
    state.history = history
    const reply = await runtime.sendMessage({ type: 'save', key, job: listing })
    expect(reply.error).toMatch(/Bookmark mismatch/)
  }
  expect(state.requests.filter((r) => r.name !== 'check' && r.body)).toEqual([])
})

it('distinguishes unavailable employer evidence from no filings and a confirmed match on retry', async () => {
  const { state } = await openPanel()
  state.filings = { state: 'unavailable' }
  await click('Check job')
  expect(screen.getByText('Check unavailable')).toBeVisible()
  expect(screen.queryByText('No matching filings')).toBeNull()
  state.filings = { state: 'review' }
  await click('Refresh checks')
  expect(screen.getByText('Review employer match')).toBeVisible()
  state.filings = { employer: 'Studio', filings: 12, first_date: '2024-01-01', last_date: '2025-08-10' }
  await click('Refresh checks')
  expect(screen.getByText('Studio · 12 filings · 2024-01-01 – 2025-08-10')).toBeVisible()
  expect(screen.getByRole('link', { name: 'H-1B history' })).toHaveAttribute('href', web + '/h1b?employer=Studio')
  expect(state.requests.map(({ name }) => name)).toEqual(['check', 'check', 'check'])
})

//= openspec/changes/harden-chrome-autofill/specs/chrome-application-context/spec.md#requirement-expiry-recovery
//# The panel SHALL clear expired reviews and provide reconnection independently of page capture without removing a newer session.
it.each(['stalled', 'failed', 'unreadable', 'timer first', 'storage first'])('offers immediate reconnection on expiry with %s capture', async (mode) => {
  const { state, runtime, storage, tabs, scripting, identity } = await expiringPanel()
  const oldValue = state.session
  const notifyRemoval = () => act(async () => storage.onChanged.emit({ session: { oldValue } }, 'session'))
  if (mode === 'storage first') {
    vi.setSystemTime(Date.parse(oldValue.expires_at))
    state.session = undefined
    await notifyRemoval()
  } else {
    if (mode === 'stalled') vi.spyOn(scripting, 'executeScript').mockImplementation(() => new Promise(() => {}))
    if (mode === 'failed') vi.spyOn(scripting, 'executeScript').mockRejectedValue(new Error('unavailable'))
    if (mode === 'unreadable') state.listing = null
    await act(async () => tabs.onUpdated.emit(1, { status: 'complete' }, { windowId: 3, active: true }))
    await advanceClock(400)
  }
  expectExpired(state)
  expect(screen.queryByText('Designer')).toBeNull()
  const consent = screen.getByRole('button', { name: 'Connect OfferPlus' })
  fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
  expect(consent).toHaveFocus()
  // A click can finish before the worker completes the interactive sign-in.
  const gate = Promise.withResolvers()
  const launch = identity.launchWebAuthFlow
  identity.launchWebAuthFlow = async (options) => {
    await gate.promise
    return launch(options)
  }
  const send = vi.spyOn(runtime, 'sendMessage')
  await act(async () => { fireEvent.click(consent) })
  expect(send).toHaveBeenCalledTimes(1)
  expect(send).toHaveBeenCalledWith({ type: 'connect' })
  expect(state.session).toBeUndefined()
  expect(state.requests).toEqual([])
  // Await the worker reply, since the following page capture may never settle.
  await act(async () => {
    gate.resolve()
    await expect(send.mock.results[0].value).resolves.toStrictEqual({ value: undefined })
  })
  expect(state.session.access).not.toBe(oldValue.access)
  const fresh = state.session
  expect(Date.parse(fresh.expires_at)).toBeGreaterThan(Date.now())
  if (mode === 'storage first') await advanceClock(400)
  else await notifyRemoval()
  expect(state.session).toBe(fresh)
  expect(screen.getByText('Account')).toBeVisible()
  expect(screen.queryByText('Session expired. Connect OfferPlus again.')).toBeNull()
  expect(state.requests.map(({ name }) => name)).toEqual(['exchange'])
})

it('leaves the renewed session intact when the last cleanup read returns an old value', async () => {
  const fixture = await expiringPanel()
  const { state, storage } = fixture
  const old = state.session
  const gate = Promise.withResolvers()
  const get = storage.session.get
  let expiredReads = 0
  storage.session.get = async () => {
    const result = await get()
    if (result.session === old && ++expiredReads === 3) await gate.promise
    return result
  }
  await advanceClock(400)
  expect(expiredReads).toBe(3)
  const next = await renew(fixture, old.identity)
  await act(async () => gate.resolve())
  expect(state.session).toBe(next)
  expect(screen.getByText('Account')).toBeVisible()
})

//= openspec/changes/harden-chrome-autofill/specs/chrome-application-context/spec.md#requirement-incomplete-workday-evidence
//# The panel SHALL offer local confirmation for consistent incomplete Workday forms within the original five seconds without treating a URL hint as a verified listing.
it.each(['direct', 'switch'])('lets a partial Workday %s recover on the original deadline and retry', async (mode) => {
  vi.useFakeTimers()
  const { state, scripting, tabs } = browser()
  const link = 'https://sample.wd5.myworkdayjobs.com/Careers/job/Designer_R42'
  const current = mode === 'switch' ? 'R43' : 'R42'
  const partial = {
    platform: 'Workday', link: link.replace('R42', current), formRequisition: current,
    waiting: true, title: '', company: 'Studio', externalId: '', sponsorship: '',
  }
  state.listing = mode === 'switch' ? { ...listing, platform: 'Workday', link, externalId: 'R42' } : partial
  const execute = scripting.executeScript
  scripting.executeScript = async (req) => req.args?.[0]?.probe ? [{ result: 'form' }] : execute(req)
  await act(async () => { render(createElement(JobReview)) })
  if (mode === 'switch') {
    expect(screen.getByText('Designer')).toBeVisible()
    state.listing = partial
    await act(async () => tabs.onUpdated.emit(1, { url: partial.link }, { windowId: 3, active: true }))
  }
  for (const retry of [false, true]) {
    if (retry) await act(async () => { fireEvent.click(screen.getByText('Try again')) })
    await advanceClock(5000)
    expect(screen.getByRole('heading', { name: 'Enter job details' })).toHaveFocus()
    expect(screen.getByLabelText('Employer')).toHaveValue('Studio')
    expect(screen.getByLabelText('Job title')).toHaveValue('')
    expect(screen.queryByText('Use this job')).toBeNull()
    expect(screen.getByRole('alert')).toHaveTextContent(current)
    expect(screen.getByText('Confirm this job')).toBeDisabled()
  }
  fireEvent.change(screen.getByLabelText('Job title'), { target: { value: 'New role' } })
  fireEvent.click(screen.getByText('Confirm this job'))
  expect(screen.getByText('Review autofill')).toBeEnabled()
  fireEvent.click(screen.getByRole('tab', { name: 'Job' }))
  expect(screen.getByText('Check job')).toBeDisabled()
  expect(screen.getByText('Save job')).toBeDisabled()
  expect(state.requests).toEqual([])
})

async function dispatchedFill(pause, field) {
  vi.useFakeTimers()
  const fixture = browser()
  const { state, scripting, runtime } = fixture
  state.listing = { ...listing, platform: 'Workday' }
  vi.stubGlobal('offerPlusCapture', () => state.listing)
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}])
  const form = document.createElement('form')
  form.dataset.automationId = 'applicationForm'
  form.innerHTML = `
    <label>Phone<input data-automation-id="phone-number"></label>
    <label>Email<input data-automation-id="email"></label>
    <label>First name<input data-automation-id="legalNameSection_firstName"></label>
    <label>Last name<input data-automation-id="legalNameSection_lastName" value="Kept"></label>
    <fieldset><legend>Signature</legend><label>LinkedIn<input data-automation-id="linkedin"></label></fieldset>
  `
  for (const input of form.elements) input.style.visibility = 'visible'
  document.body.append(form)
  const writes = []
  form.oninput = (e) => writes.push(e.target.value)
  form.onsubmit = (event) => { event.preventDefault(); writes.push('submit') }
  const gate = Promise.withResolvers()
  let paused = false
  const hold = async () => {
    paused = true
    await gate.promise
  }
  const sender = { id, tab: { id: 1, windowId: 3 }, frameId: 0, documentId: 'document' }
  runtime.connect = (client, { name }) => {
    expect(client).toBe(id)
    const panel = events()
    const page = events()
    state.closePanel = () => page.emit()
    runtime.onConnect.emit({ sender, name, onDisconnect: panel, disconnect: state.closePanel })
    return { onDisconnect: page, disconnect: () => panel.emit() }
  }
  const send = runtime.sendMessage
  runtime.sendMessage = async (message) => {
    if (!['authorizeField', 'confirmField'].includes(message.type)) return send(message)
    const atField = message.index === field - 1
    if (atField && pause === 'before' && message.type === 'authorizeField') await hold()
    const allowed = await new Promise((resolve) => {
      if (!runtime.onMessage.emit(message, sender, resolve).includes(true)) resolve(false)
    })
    // Delay delivery of a real affirmative response, including the final confirmation.
    if (atField && allowed === true && pause === message.type) await hold()
    return allowed
  }
  const execute = scripting.executeScript
  scripting.executeScript = async (req) => {
    if (req.func !== applicationForm) return execute(req)
    const [operation] = req.args
    if (operation.answers && pause === 'dispatch') await hold()
    return [{ frameId: 0, documentId: 'document', result: await req.func(operation) }]
  }
  await act(async () => { render(createElement(JobReview)) })
  fireEvent.click(screen.getByText('Review autofill'))
  const profile = {
    nameData: { firstName: 'Excluded', lastName: 'Replacement' },
    contactData: { phoneNumber: '5550100', email: 'sample@example.test' },
    linkedin: 'https://example.test/manual',
  }
  const file = new File([JSON.stringify(profile)], 'approved.json')
  await act(async () => { fireEvent.change(screen.getByLabelText('Profile JSON'), { target: { files: [file] } }) })
  fireEvent.click(screen.getByText('Fill First name'))
  expect(screen.getByText(/Protected · always manual/)).toBeVisible()
  await act(async () => { fireEvent.click(screen.getByText('Fill selected (2)')) })
  await advanceClock(5)
  return { ...fixture, form, writes, gate, paused }
}

async function interruptFill(fixture, change) {
  const { state, storage, form, tabs } = fixture
  const oldValue = state.session
  if (change === 'remove') {
    state.session = undefined
    await act(async () => storage.onChanged.emit({ session: { oldValue } }, 'session'))
  }
  if (change === 'same' || change === 'different') await renew(fixture, change === 'same' ? 'first' : 'second')
  if (change === 'tab') {
    state.active = 3
    await act(async () => tabs.onActivated.emit({ tabId: 3, windowId: 3 }))
  }
  if (change === 'loading')
    await act(async () => tabs.onUpdated.emit(1, { status: 'loading' }, { active: true, windowId: 3 }))
  if (change === 'closed') state.closePanel()
  if (change === 'leave') fireEvent.click(screen.getByRole('tab', { name: 'Job' }))
  if (change === 'cancel') fireEvent.click(screen.getByText('Cancel autofill'))
  if (change === 'escape') fireEvent.keyDown(document, { key: 'Escape' })
  if (change === 'disconnect') {
    fireEvent.click(screen.getByText('Account'))
    fireEvent.click(screen.getByText('Disconnect'))
  }
  if (change === 'job') state.listing = { ...state.listing, externalId: 'other' }
  if (change === 'grant') state.grant = 'another-grant'
  if (change === 'form') form.replaceWith(form.cloneNode(true))
  if (change === 'expiry') vi.setSystemTime(Date.parse(oldValue.expires_at))
}

const changes = ['remove', 'same', 'different', 'tab', 'loading', 'leave', 'closed', 'cancel', 'escape',
  'disconnect', 'job', 'form', 'expiry', 'unchanged']
//= openspec/changes/harden-chrome-autofill/specs/chrome-application-context/spec.md#requirement-live-field-consent
//# Each approved field SHALL require current consent from the reviewing panel for the same connection, grant, job, tab, document and form at execution time.
it.each([
  ...['remove', 'same', 'different', 'tab', 'unchanged'].map((change) => ['dispatch', 1, change]),
  ...['before', 'authorizeField', 'confirmField'].flatMap((pause) =>
    [1, 2].flatMap((field) => changes.map((change) => [pause, field, change]))),
  ['authorizeField', 1, 'grant'], ['authorizeField', 2, 'grant'],
])('checks the live panel at %s for field %i with %s context', async (pause, field, change) => {
  const fixture = await dispatchedFill(pause, field)
  const { state, form, writes, gate, paused } = fixture
  const earlier = field === 1 ? [] : ['5550100']
  try {
    expect(paused).toBe(true)
    expect(writes).toEqual(earlier)
    await interruptFill(fixture, change)
    await act(async () => gate.resolve())
    await advanceClock(1000)
    const expected = change === 'unchanged' ? ['5550100', 'sample@example.test'] : earlier
    expect(writes).toEqual(expected)
    const values = [...form.querySelectorAll('input')].map((node) => node.value)
    expect(values).toEqual([expected[0] ?? '', expected[1] ?? '', '', 'Kept', ''])
    expect(screen.queryByText('Proposed answers')).toBeNull()
    if (change === 'unchanged') expect(screen.getByText('Autofill results')).toBeVisible()
    if (change === 'cancel' || change === 'escape') expect(screen.getByText('Review autofill')).toBeEnabled()
    if (change === 'leave') {
      fireEvent.click(screen.getByRole('tab', { name: 'Autofill' }))
      expect(screen.getByText('Review autofill')).toBeEnabled()
      expect(screen.queryByText('approved.json')).toBeNull()
    }
    const paths = change === 'disconnect' ? ['panel', 'revoke'] : ['panel']
    expect(state.requests.every((r) => paths.includes(r.name) && !Object.keys(r.body).length)).toBe(true)
  } finally {
    gate.resolve()
    document.querySelector('form[data-automation-id=applicationForm]')?.remove()
    delete document[Symbol.for('offerplus.application')]
  }
})

it('does not let an old confirmation write to or dismiss a fresh review', async () => {
  const { form, gate, writes, paused } = await dispatchedFill('confirmField', 1)
  try {
    expect(paused).toBe(true)
    fireEvent.click(screen.getByText('Cancel autofill'))
    fireEvent.click(screen.getByText('Review autofill'))
    await selectProfileFile('fresh.json')
    await act(async () => gate.resolve())
    await advanceClock(1000)
    expect(writes).toEqual([])
    expect(screen.getByText('fresh.json')).toBeVisible()
    fireEvent.click(screen.getByText('Fill Email'))
    await act(async () => { fireEvent.click(screen.getByText('Fill selected (1)')) })
    await advanceClock(1000)
    expect(writes).toEqual(['5550100'])
    expect(screen.getByText('Autofill results')).toBeVisible()
  } finally {
    gate.resolve()
    form.remove()
    delete document[Symbol.for('offerplus.application')]
  }
})

it('refuses a write if the live port closes during the final field checks', async () => {
  const { form, state, gate, writes, paused } = await dispatchedFill('confirmField', 2)
  try {
    expect(paused).toBe(true)
    vi.spyOn(form.elements[1], 'maxLength', 'get').mockImplementation(() => {
      state.closePanel()
      return 100
    })
    await act(async () => gate.resolve())
    await advanceClock(1000)
    expect(writes).toEqual(['5550100'])
    expect(form.elements[1]).toHaveValue('')
  } finally {
    gate.resolve()
    form.remove()
    delete document[Symbol.for('offerplus.application')]
  }
})

it('retains edits and keyboard focus on the same recovery prompt only', async () => {
  vi.useFakeTimers()
  const { state, tabs, scripting } = browser()
  state.listing = {
    ...listing, platform: 'Workday', externalId: '', waiting: true, title: '', company: '',
    formRequisition: 'R42',
  }
  const execute = scripting.executeScript
  scripting.executeScript = async (req) => req.args?.[0]?.probe ? [{ result: 'stable' }] : execute(req)
  await act(async () => { render(createElement(JobReview)) })
  await advanceClock(5000)
  const title = screen.getByLabelText('Job title')
  fireEvent.change(title, { target: { value: 'Reviewed role' } })
  const tab = screen.getByRole('tab', { name: 'Job' })
  tab.focus()
  const redraw = () => act(async () => tabs.onUpdated.emit(1, { status: 'complete' }, { windowId: 3, active: true }))
  await redraw()
  expect(tab).toHaveFocus()
  expect(screen.getByLabelText('Job title')).toHaveValue('Reviewed role')
  state.listing = { ...state.listing, formRequisition: 'R43', link: state.listing.link + '3' }
  await redraw()
  expect(screen.getByLabelText('Job title')).toHaveValue('')
  expect(screen.getByRole('heading', { name: 'Enter job details' })).toHaveFocus()
})
