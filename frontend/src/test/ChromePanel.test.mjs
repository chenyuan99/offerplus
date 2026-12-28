import userEvent from '@testing-library/user-event'
import { supabase } from '../lib/supabase'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createElement, useState } from 'react'
import { createHash } from 'node:crypto'
import { ResumeVersions } from '../components/ResumeVersions'
import { afterEach, expect, it, vi } from 'vitest'
import { JobReview } from '../../../extension/src/JobReview'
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

// Wire the real popup, worker, side panel and private editor together in memory.
// Only Chrome APIs and the remote data layer are fakes.
function browser() {
  const state = {
    active: 1,
    actor: 'sidepanel',
    history: {},
    application: true,
    allowed: true,
    listing: { ...listing },
    requests: [],
    messages: [],
    session: { identity: 'first', access: 'synthetic', expires_at: new Date(Date.now() + 60000).toISOString() },
  }
  const getURL = (path) => 'chrome-extension://' + id + '/' + path
  const runtime = {
    id,
    getURL,
    getManifest: () => ({
      host_permissions: [state.offline ? 'https://preview.invalid/*' : 'https://api.test/*'],
    }),
    onConnectExternal: events(),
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
    runtime,
    tabs,
    storage,
    identity,
    sidePanel: { open: vi.fn() },
    windows: { getCurrent: async () => ({ id: 3 }) },
    scripting: {
      executeScript: async ({ files }) => [
        { documentId: 'document', result: files.includes('review.js') ? 'Local text' : state.listing },
      ],
    },
  }
  vi.stubGlobal('chrome', chrome)
  vi.stubGlobal('fetch', async (url, options) => {
    const path = new URL(url).pathname
    const name = path.split('/').at(-1)
    const body = options.body && JSON.parse(options.body)
    state.requests.push({ name, body })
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
    if (name === 'panel') return Response.json({ grantId: grant })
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
  render(createElement(JobReview, { panel: true }))
  await click('Review current tab')
  return fixture
}
async function openWorkspace() {
  await click('Check job')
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
//# The extension SHALL offer an explicitly opened side panel with keyboard-accessible job checks and saving while retaining the toolbar popup.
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
  expect(state.requests.map((x) => x.name)).toEqual(['check', 'saved-jobs'])
  await click('Mark as applied')
  await click('Confirm I applied')
  expect(state.requests.at(-1).name).toBe('apply')
  expect(screen.getByText('Already applied')).toBeVisible()
  await click('Disconnect')
  expect(state.session).toBeUndefined()
  await click('Connect OfferPlus')
  expect(screen.getByText('OfferPlus connected.')).toBeVisible()
})

it('rejects a stale job, edited identity, revoked session and unapproved description', async () => {
  const { state, tabs, storage } = await openPanel()
  state.history = { possible_id: 5 }
  await click('Check job')
  expect(document.activeElement.id).toBe('similar-job')
  await click('Use this separate posting')
  expect(document.activeElement.id).toBe('resume-title')
  await click('Tailor in ResumeGPT')
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(document.activeElement.id).toBe('begin-review')
  fireEvent.change(screen.getByLabelText('Employer'), { target: { value: 'New Co' } })
  await click('Confirm this job')
  state.listing = { ...listing, externalId: 'R2' }
  await click('Check job')
  expect(screen.getByRole('alert')).toHaveTextContent('Listing changed')
  await click('Review current tab')
  expect(screen.getByRole('alert')).toHaveTextContent('R1 → R2')
  await click('Cancel')
  state.listing = listing
  await click('Review current tab')
  act(() => tabs.onUpdated.emit(1, { status: 'loading' }, { active: true, windowId: 3 }))
  expect(screen.getByRole('alert')).toHaveFocus()
  act(() => storage.onChanged.emit({ session: { newValue: {} } }, 'session'))
  await click('Review current tab')
  state.failure = 503
  await click('Check job')
  expect(screen.getByRole('alert')).toHaveFocus()
  state.failure = 401
  await click('Check job')
  expect(state.session).toBeUndefined()
  expect(state.requests.every((x) => x.name === 'check')).toBe(true)
})

//= openspec/changes/add-job-side-panel/specs/job-side-panel/spec.md#requirement-consented-workspace-return
//# The panel SHALL accept a summary only from the paired ResumeGPT tab after explicit consent and a fresh grant, owner and opportunity check.
it('hands off one popup launch, pairs only the correct frame, and rejects failed consent or changed returns', async () => {
  const { state, runtime, sidePanel, tabs } = browser()
  state.actor = 'popup'
  const popup = render(createElement(JobReview, { panel: false }))
  await click('Open side panel')
  expect(sidePanel.open).toHaveBeenCalledWith({ windowId: 3 })
  popup.unmount()
  state.actor = 'sidepanel'
  render(createElement(JobReview, { panel: true }))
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
    editor.rerender(createElement(PanelWorkspace, { ...props, selected: undefined, text: 'Draft', linked: null })),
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
  await click('Tailor in ResumeGPT')
  state.history = { application_id: 43 }
  await share()
  expect(screen.getByRole('alert')).toHaveTextContent('Could not verify')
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
  expect(screen.getByRole('alert')).toHaveTextContent('Connection ended')
  cleanup()
  state.offline = true
  state.session = undefined
  render(createElement(JobReview, { panel: false }))
  expect(await screen.findByText('Offline preview')).toBeVisible()
  expect(screen.queryByText('Save job')).toBeNull()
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
  expect(screen.getByRole('alert')).toHaveTextContent('Could not verify')
  await click('Review current tab')
  expect(screen.getByRole('alert')).toHaveTextContent('Requisition changed')
  expect(await screen.findByText(/Panel disconnected/)).toBeVisible()
  const stale = await runtime.sendMessage({ type: 'panelGrant', connection: 'old' })
  expect(stale.error).toMatch(/Account changed/)
})

it('fails closed on a conflicting target, a grant error or a disconnected workspace', async () => {
  const { state } = await openPanel()
  await click('Check job')
  await click('Tailor in ResumeGPT')
  state.failure = 409
  await click('Approve and open ResumeGPT')
  expect(screen.getByRole('alert')).toHaveTextContent('Job changed')
  state.failure = 0
  await click('Review current tab')
  await openWorkspace()
  render(createElement(PanelWorkspace, props))
  state.failure = 403
  await share()
  expect(state.messages.some((msg) => msg.summary)).toBe(false)
  act(() => state.port.onDisconnect.emit())
  expect(await screen.findByText(/Panel disconnected/)).toBeVisible()
})
