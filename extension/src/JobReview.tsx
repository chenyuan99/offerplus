import type { PanelSummary, WorkspaceAction } from '../../frontend/src/services/panelSummary.ts'
import { Autofill, type Drafts } from './Autofill'
import { useWorkspace } from './useWorkspace'
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { canOfferPrior, samePosting, useListingChanges, usePanel } from './usePanel'
import {
  apiOrigin,
  web,
  fields,
  destination,
  type Message,
  type Checks,
  type Snapshot,
  type Listing,
} from './contracts.ts'
import { Owlffer } from '../../frontend/src/components/Owlffer'

const states: Record<string, string> = {
  active: 'Active restriction',
  unknown_end: 'Restricted · end unknown',
  review_required: 'Review employer alias',
  scheduled: 'Scheduled restriction',
  expired: 'Expired',
  cleared: 'Cleared',
  untracked: 'Untracked · verify policy',
}
function dateInput() {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}
function historyText(history: Checks['history']) {
  if (history.state === 'unavailable') return 'Check unavailable'
  if (history.application_id) return 'Already applied'
  if (history.possible_id) return 'Similar role · review'
  return 'No matching application'
}
//= openspec/changes/add-chrome-extension/specs/chrome-extension/spec.md#requirement-independent-job-checks
//# The extension SHALL present cooldowns, historical filings and sponsorship language as independent evidence and identify unavailable checks.
function Results({ checks, job }: Readonly<{ checks: Checks; job: Listing }>) {
  const { history, cooldown, filings } = checks
  const id = history.application_id || history.possible_id
  const summary = filings.employer
    ? `${filings.employer} · ${filings.filings} filings · ${filings.first_date ?? '?'} – ${filings.last_date ?? '?'}`
    : ({ review: 'Review employer match', none: 'No matching filings' } as Record<string, string>)[
        filings.state ?? ''
      ] || 'Check unavailable'
  return (
    <dl tabIndex={-1} id="job-checks" aria-label="Job checks">
      <div>
        <dt>History</dt>
        <dd>
          {id ? (
            <a target="_blank" rel="noreferrer" href={web + '/edit/' + id}>
              {historyText(history)}
            </a>
          ) : (
            historyText(history)
          )}
        </dd>
      </div>
      <div>
        <dt>Cooldown</dt>
        <dd>{states[cooldown.state] ?? 'Check unavailable'}</dd>
      </div>
      <div>
        <dt>
          <a href={web + '/h1b?employer=' + encodeURIComponent(job.company)} target="_blank" rel="noreferrer">
            H-1B history
          </a>
        </dt>
        <dd>{summary}</dd>
      </div>
    </dl>
  )
}

function WorkspaceControls({
  summary,
  busy,
  applied,
  focus,
}: Readonly<{
  summary?: PanelSummary
  busy: boolean
  applied: boolean
  focus: (action: WorkspaceAction) => void
}>) {
  return (
    <>
      {summary ? (
        <>
          <dl className="version">
            <div>
              <dt>Working version</dt>
              <dd>
                {summary.label} {summary.selected && <small>Version {summary.selected.slice(0, 8)}</small>}
              </dd>
            </div>
            <div>
              <dt>Linked to application</dt>
              <dd>
                {summary.linkedName ?? 'No version linked'}{' '}
                {summary.linked && <small>Version {summary.linked.slice(0, 8)}</small>}
              </dd>
            </div>
            <div>
              <dt>Confirmed sent file</dt>
              <dd>
                {summary.confirmedName ?? 'No confirmation'}
                {summary.sentDate && ' · ' + summary.sentDate}
                {summary.confirmedVersion && !summary.confirmed && (
                  <small>Version only · no confirmed file</small>
                )}
                {summary.confirmed && <small>Event {summary.confirmed.slice(0, 8)}</small>}
              </dd>
            </div>
          </dl>
          {summary.confirmed && (
            <button disabled={busy} onClick={() => focus('original')}>
              Inspect confirmed file
            </button>
          )}
          <h2>Keyword coverage · {summary.coverage === null ? 'Unavailable' : summary.coverage + '%'}</h2>
          {summary.groups.map((group) => (
            <p key={group.category}>
              <b>{group.category}</b> · {group.matched} matched · {group.missing} missing
              {group.library > 0 && ' · ' + group.library + ' with library evidence'}
            </p>
          ))}
        </>
      ) : (
        <p>Share a fresh summary from ResumeGPT to see the selected version here.</p>
      )}
      <button disabled={busy} onClick={() => focus('preview')}>
        Preview résumé
      </button>
      <button disabled={busy} onClick={() => focus('switch')}>
        Switch version
      </button>
      <button disabled={busy} onClick={() => focus('tailor')}>
        Tailor in ResumeGPT
      </button>
      <button disabled={busy} onClick={() => focus('evidence')}>
        Requirements and evidence
      </button>
      {applied && (
        <button disabled={busy} onClick={() => focus('history')}>
          Review submission history
        </button>
      )}
    </>
  )
}

function ReviewDescription({
  value,
  busy,
  change,
  approve,
  cancel,
}: Readonly<{
  value: string
  busy: boolean
  change: (text: string) => void
  approve: () => void
  cancel: () => void
}>) {
  const input = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    input.current?.focus()
  }, [])
  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) cancel()
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [busy, cancel])
  return (
    <div className="review">
      <label htmlFor="approved-description">Review description</label>
      <textarea
        ref={input}
        id="approved-description"
        rows={5}
        maxLength={20000}
        disabled={busy}
        value={value}
        placeholder="Paste the job description"
        onChange={(e) => change(e.target.value)}
      />
      <p>
        Approve sends the reviewed text, title, employer and link to your OfferPlus account for ResumeGPT. It
        replaces the saved description. Leave the text empty to keep the saved description.
      </p>
      <button disabled={busy} onClick={approve}>
        Approve and open ResumeGPT
      </button>
      <button disabled={busy} onClick={cancel}>
        Cancel transfer
      </button>
    </div>
  )
}

function ApplicationControls({
  saved,
  checks,
  confirming,
  review,
  setConfirming,
  date,
  setDate,
  busy,
  record,
}: Readonly<{
  saved: string
  checks?: Checks
  confirming: boolean
  review?: string
  setConfirming: (show: boolean) => void
  date: string
  setDate: (date: string) => void
  busy: boolean
  record: () => void
}>) {
  return (
    <>
      {saved && !checks && <p>Check the job before recording an application.</p>}
      {saved &&
        checks &&
        !checks.history.application_id &&
        !checks.history.state &&
        !confirming &&
        review === undefined && (
          <button id="mark-applied" disabled={busy} onClick={() => setConfirming(true)}>
            Mark as applied
          </button>
        )}
      {confirming && (
        <div>
          <label htmlFor="submission-date">When did you submit on the employer’s site?</label>
          <input
            id="submission-date"
            type="date"
            max={dateInput()}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          <button disabled={!date || busy || date > dateInput()} onClick={record}>
            Confirm I applied
          </button>
          <button disabled={busy} onClick={() => setConfirming(false)}>
            Cancel
          </button>
        </div>
      )}
    </>
  )
}

function workspaceTarget(result: { applicationId?: number; savedJobId?: string }) {
  const params = new URLSearchParams()
  if (
    result.applicationId &&
    !result.savedJobId &&
    Number.isSafeInteger(result.applicationId) &&
    result.applicationId > 0
  )
    params.set('applicationId', String(result.applicationId))
  else if (!result.applicationId && result.savedJobId && /^[0-9a-f-]{36}$/i.test(result.savedJobId))
    params.set('savedJobId', result.savedJobId)
  else throw new Error('Review the listing again.')
  return params
}

function eligibility(
  job: Listing | undefined,
  checks: Checks | undefined,
  similarReviewed: boolean,
  confirming: boolean,
) {
  const valid = job?.title.trim() && job?.company.trim()
  const similar = checks?.history.possible_id && !checks.history.application_id && !similarReviewed
  const canReview = valid && !confirming && !similar && checks && !checks.history.state
  return { valid, similar, canReview }
}

const sections = ['Job', 'Résumé', 'Autofill'] as const
type Section = (typeof sections)[number]

//= openspec/changes/unify-chrome-panel/specs/panel-session/spec.md#requirement-section-navigation
//# The panel SHALL expose keyboard tabs for Job, Résumé and Autofill with visible Job actions disabled until safe.
function Tabs({ selected, select }: Readonly<{ selected: Section; select: (name: Section) => void }>) {
  return (
    <div role="tablist" aria-label="OfferPlus sections" aria-describedby="section-keys">
      {sections.map((section, i) => (
        <button
          key={section}
          id={'section-' + i}
          role="tab"
          aria-controls="current-section"
          aria-selected={section === selected}
          tabIndex={section === selected ? 0 : -1}
          onClick={() => select(section)}
          onKeyDown={(e) => {
            if (e.ctrlKey || e.metaKey || e.altKey) return
            const next: Record<string, number> = {
              j: 0,
              r: 1,
              a: 2,
              Home: 0,
              End: 2,
              ArrowLeft: (i + 2) % 3,
              ArrowRight: (i + 1) % 3,
            }
            if (!Object.hasOwn(next, e.key)) return
            e.preventDefault()
            select(sections[next[e.key]])
            document.getElementById('section-' + next[e.key])?.focus()
          }}
        >
          {section}
        </button>
      ))}
    </div>
  )
}

function Account({
  connected,
  busy,
  disconnect,
  canConnect,
}: Readonly<{ connected: boolean; busy: boolean; canConnect: boolean; disconnect: () => void }>) {
  const button = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
        button.current?.focus()
      }
    }
    document.addEventListener('keydown', dismiss)
    return () => document.removeEventListener('keydown', dismiss)
  }, [open])
  if (!apiOrigin()) return <small>Offline preview</small>
  if (!connected)
    return (
      <button
        className="connect-link"
        aria-describedby="connection-details"
        disabled={!canConnect || busy}
        onClick={() => document.getElementById('connect')?.focus()}
      >
        Connect
      </button>
    )
  return (
    <div
      className="account"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <button ref={button} aria-expanded={open} onClick={() => setOpen(!open)}>
        Account
      </button>
      {open && (
        <div>
          <a href={web + '/saved-jobs'} target="_blank" rel="noreferrer">
            Saved jobs ↗
          </a>
          <button
            disabled={busy}
            onClick={() => {
              setOpen(false)
              disconnect()
            }}
          >
            Disconnect
          </button>
        </div>
      )}
    </div>
  )
}

//= openspec/changes/add-job-side-panel/specs/job-side-panel/spec.md#requirement-explicit-panel-access
//# The extension SHALL offer an explicitly opened side panel with keyboard-accessible job checks and saving directly from the toolbar.
export function JobReview() {
  const drafts = useRef<Drafts>(new Map())
  const recovery = useRef<RecoveryDraft | undefined>(undefined)
  useEffect(() => {
    const pending = drafts.current
    return () => pending.clear()
  }, [])
  const [section, setSection] = useState<Section>('Job')
  const [deadline, setDeadline] = useState<number | undefined>(() => Date.now() + 5000)
  const [expiredDeadline, setExpiredDeadline] = useState<number>()
  const waitTimedOut = deadline !== undefined && deadline === expiredDeadline
  const loading = deadline !== undefined && !waitTimedOut
  const [reconnect, setReconnect] = useState(false)
  const [account, setAccount] = useState(false)
  const connecting = useRef(false)
  const last = useRef<Snapshot | undefined>(undefined)
  const root = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    root.current?.focus()
  }, [])
  function select(name: Section) {
    if (section !== name) {
      setReview(undefined)
      setConfirming(false)
      setSection(name)
    }
  }
  const previous = useRef<{ snapshot: Snapshot; job: Listing } | undefined>(undefined)
  //= openspec/changes/add-job-side-panel/specs/job-side-panel/spec.md#requirement-scoped-job-review
  //# The panel SHALL suspend stale job actions across tab, document or account changes until the user reviews the active job.
  // Discarding a stale job must never erase the obligation to confirm its replacement.
  const pendingConfirmation = useRef(false)
  const [needsConfirmation, setNeedsConfirmation] = useState(false)
  const [similarReviewed, setSimilarReviewed] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [job, setJob] = useState<Listing>()
  const [checks, setChecks] = useState<Checks>()
  const [review, setReview] = useState<string>()
  const [saved, setSaved] = useState('')
  const [feedback, setFeedback] = useState<'saved' | 'wink' | 'calm'>('calm')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const [sessionExpired, setSessionExpired] = useState(false)
  //= openspec/changes/harden-chrome-autofill/specs/chrome-application-context/spec.md#requirement-expiry-recovery
  //# The panel SHALL clear expired reviews and provide reconnection independently of page capture without removing a newer session.
  const [accountDeadline, setAccountDeadline] = useState<number>()
  const error = sessionExpired ? 'Session expired. Connect OfferPlus again.' : failure
  const [confirming, setConfirming] = useState(false)
  const [date, setDate] = useState(dateInput)
  const intent = useRef('')
  useLayoutEffect(() => {
    if (busy || !intent.current) return
    const target = document.getElementById(intent.current)
    intent.current = ''
    target?.focus()
    target?.scrollIntoView({ block: 'nearest' })
  })
  function applicationPrompt(show: boolean) {
    intent.current = show ? 'submission-date' : 'mark-applied'
    setConfirming(show)
  }
  useEffect(() => {
    if (!confirming || busy) return
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') applicationPrompt(false)
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [confirming, busy])
  const revision = useRef(0)
  // Keep uncertain writes across tab refreshes, never their credentials or responses.
  const pendingSaves = useRef(new Set<string>())
  const saveKey = (listing: Listing) =>
    JSON.stringify([snapshot?.connection, listing.externalId, fields(listing)])
  const retrySave = Boolean(job && pendingSaves.current.has(saveKey(job)))
  const notice = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (loading || intent.current) return
    const active = document.activeElement
    if (active !== document.body && active !== notice.current && !active?.matches(':disabled')) return
    const next = error ? notice.current : heading.current
    next?.focus()
  })
  const workspace = useWorkspace(
    snapshot,
    job,
    (pair, fresh) => {
      receive({ snapshot: pair.snapshot, title: pair.job.title, company: pair.job.company })
      setNeedsConfirmation(false)
      setSection('Résumé')
      setChecks(fresh)
      setSaved(fresh.history.saved_id ?? '')
    },
    (message) => pause(message),
  )
  const summary = workspace.summary
  function reset() {
    workspace.invalidate()
    setReview(undefined)
    setSimilarReviewed(false)
    setChecks(undefined)
    setSaved('')
    setFeedback('calm')
    setConfirming(false)
    setDate(dateInput())
  }
  async function send<T>(message: Message): Promise<T> {
    const rev = revision.current
    const reply = await chrome.runtime.sendMessage(message)
    if (revision.current !== rev || expireIfNeeded()) throw new Error('Context changed.')
    if (reply?.error) {
      if (message.type === 'record') reset()
      if (reply.error.startsWith('Bookmark mismatch')) {
        pause(reply.error)
        throw new Error(reply.error)
      }
      if (message.type !== 'connect' && reply.disconnected) void refresh('account')
      else if (/Listing changed|Active tab changed|access/i.test(reply.error)) void refresh('page')
      throw new Error(reply.error)
    }
    if (!reply) throw new Error('Result unconfirmed. Retry safely.')
    return reply.value
  }
  async function act(fn: () => Promise<unknown>) {
    const rev = revision.current
    setBusy(true)
    setFeedback('calm')
    setFailure('')
    try {
      await fn()
    } catch (e) {
      if (revision.current === rev && !expireIfNeeded()) {
        intent.current = 'review-error'
        setFailure(e instanceof Error ? e.message : 'Retry this action.')
      }
    } finally {
      if (revision.current === rev) setBusy(false)
    }
  }
  function pause(message: string, forget = false) {
    revision.current++
    if (forget) {
      pendingSaves.current.clear()
      previous.current = undefined
      pendingConfirmation.current = false
      workspace.clear()
    }
    reset()
    setSnapshot(undefined)
    setJob(undefined)
    setBusy(false)
    intent.current = ''
    if (message) setDeadline(undefined)
    setFailure(message)
  }
  function receive({
    snapshot: next,
    title,
    company,
  }: {
    snapshot: Snapshot
    title?: string
    company?: string
  }) {
    revision.current++
    reset()
    setBusy(false)
    setFailure('')
    if (next.connected) {
      setSessionExpired(false)
      setAccountDeadline(next.expires)
    }
    if (previous.current?.snapshot.connection !== next.connection) previous.current = undefined
    if (recovery.current?.key !== next.key) recovery.current = undefined
    if (next.listing.waiting) {
      const prior = previous.current
      if (prior && !canOfferPrior(prior.job, next.listing)) {
        previous.current = undefined
      }
      pendingConfirmation.current = true
      discard(next.tabId)
      setNeedsConfirmation(true)
      setJob(undefined)
      setSnapshot(next)
      setAccount(next.connected)
      return
    }
    setDeadline(undefined)
    const prior = previous.current
    const same = prior && samePosting(prior.snapshot, next)
    const listing = { ...next.listing }
    if (prior && !same && (prior.job.platform === 'Workday' || listing.platform === 'Workday')) {
      pendingConfirmation.current = true
      previous.current = undefined
    }
    if (same && !next.listing.formRequisition) {
      listing.title = prior.job.title
      listing.company = prior.job.company
    }
    if (title && title !== next.listing.title) listing.title = title
    if (company && company !== next.listing.company) listing.company = company
    const confirm =
      Boolean(next.listing.formRequisition) ||
      pendingConfirmation.current ||
      Boolean(prior && !same && !drafts.current.has(next.tabId)) ||
      !next.listing.title ||
      !next.listing.company ||
      !next.listing.externalId ||
      listing.title !== next.listing.title ||
      listing.company !== next.listing.company
    workspace.review(next, listing)
    setNeedsConfirmation(confirm)
    setSnapshot(next)
    setJob(listing)
    if (!confirm) previous.current = { snapshot: next, job: listing }
    setAccount(next.connected)
    last.current = next
  }
  function discard(id: number) {
    drafts.current.delete(id)
  }
  // One deadline covers same-tab updates, including time spent awaiting capture.
  // During a stalled read only retry is safe. refresh invalidates its late reply.
  useEffect(() => {
    if (deadline === undefined) return
    const timer = setTimeout(() => setExpiredDeadline(deadline), Math.max(0, deadline - Date.now()))
    return () => clearTimeout(timer)
  }, [deadline])
  useListingChanges(snapshot, (id) => {
    discard(id)
    void refresh('page', id)
  })
  const expireIfNeeded = usePanel(
    accountDeadline ?? snapshot?.expires ?? workspace.expiry?.expires,
    (reason, id) => {
      if (reason === 'account' && connecting.current) return
      void refresh(reason, id)
    },
    discard,
  )
  // A resumed panel may receive a click or file selection before its timer runs.
  function guardSession(event: React.SyntheticEvent) {
    if (!expireIfNeeded()) return
    event.preventDefault()
    event.stopPropagation()
  }
  async function refresh(reason: string, id?: number) {
    // The worker's storage removal can itself refresh the panel while signed out.
    if (reason === 'expired') setSessionExpired(true)
    const accountChange = reason === 'account' || reason === 'expired'
    const before = last.current
    if (accountChange) {
      drafts.current.clear()
      setAccountDeadline(undefined)
      setAccount(false)
      last.current = undefined
    }
    pause('', accountChange)
    const restart = accountChange || reason === 'tab' || reason === 'retry'
    if (restart || reason === 'loading') recovery.current = undefined
    setDeadline((current) => (restart || current === undefined ? Date.now() + 5000 : current))
    if (reason === 'loading') {
      setSection('Job')
      return
    }
    const rev = revision.current
    if (!accountChange) setSection('Job')
    try {
      // Arm the deadline even when the active page never answers.
      const [reply, local, win] = await Promise.all([
        chrome.runtime.sendMessage({ type: 'capture' }),
        chrome.storage.local.get('reconnect'),
        chrome.windows.getCurrent(),
        chrome.storage.session.get('session').then(({ session }) => {
          if (rev !== revision.current || !session) return
          const expires = Date.parse(session.expires_at)
          if (expires > Date.now()) {
            setAccountDeadline(expires)
            setAccount(true)
            setSessionExpired(false)
          } else {
            setSessionExpired(true)
          }
        }),
      ])
      if (rev !== revision.current) return
      setReconnect(Boolean(local.reconnect))
      const next = verifiedPage(reply, win.id, id, reason, drafts.current)
      if (!next.connected && (reason === 'expired' || sessionExpired)) {
        setDeadline(undefined)
        return false
      }
      if (next.expires !== undefined && next.expires <= Date.now()) return void refresh('expired')
      if (!accountChange || !sameDocument(before, next)) setSection(defaultSection(next))
      receive({ snapshot: next })
      return next.connected
    } catch (e) {
      if (rev === revision.current) pause(captureError(e))
    }
  }
  //= openspec/changes/integrate-owlffer-discovery/specs/discovery-feedback/spec.md#requirement-connection-feedback
  //# The Chrome panel SHALL wink only after an explicit connection succeeds and a fresh capture confirms the session.
  async function connect() {
    connecting.current = true
    try {
      await send({ type: 'connect' })
      if (await refresh('account')) setFeedback('wink')
    } finally {
      connecting.current = false
    }
  }
  function cancelReview() {
    setReview(undefined)
    intent.current = 'begin-review'
  }
  const activeRevision = revision.current
  const key = snapshot?.key ?? ''
  const { valid, similar, canReview } = eligibility(job, checks, similarReviewed, confirming)
  async function tailor() {
    if (!job || !canReview || review === undefined) return
    const result = await send<{ applicationId?: number; savedJobId?: string }>({
      type: 'tailor',
      key,
      job: fields(job),
      reviewed: review,
      confirmed: true,
      expected: checks ? destination(checks.history) : undefined,
    })
    const params = workspaceTarget(result)
    reset()
    await workspace.open(params)
  }
  function presentChecks(result: Checks) {
    intent.current =
      result.history.possible_id && !result.history.application_id ? 'similar-job' : 'job-checks'
    setChecks(result)
    if (!retrySave) setSaved(result.history.saved_id ?? '')
  }
  async function execute(type: 'check' | 'save' | 'record') {
    if (!job || !valid || needsConfirmation) return
    const payload = { job: fields(job), key }
    const rev = revision.current
    workspace.invalidate()
    if (type === 'check') {
      setSaved('')
      setChecks(undefined)
      setSimilarReviewed(false)
      const result = await send<Checks>({ type, ...payload })
      if (rev === revision.current) presentChecks(result)
    } else if (type === 'save') {
      const attempt = saveKey(job)
      pendingSaves.current.add(attempt)
      const result = await send<{ id: string }>({ type, ...payload })
      if (!result.id) throw new Error('Save unconfirmed. Retry.')
      if (rev !== revision.current) return
      pendingSaves.current.delete(attempt)
      setSaved(result.id)
      setChecks((prev) => prev && { ...prev, history: { ...prev.history, saved_id: result.id } })
      intent.current = 'saved-state'
      setFeedback('saved')
    } else {
      const submitted = new Date(date + 'T00:00:00').toISOString()
      const result = await send<{ id: number }>({ type, ...payload, id: saved, submitted, confirmed: true })
      if (!Number.isSafeInteger(result.id) || result.id <= 0)
        throw new Error('Application unconfirmed. Check again.')
      intent.current = 'job-checks'
      setReview(undefined)
      workspace.clear()
      setChecks((prev) => prev && { ...prev, history: { application_id: result.id, saved_id: saved } })
      setConfirming(false)
    }
  }
  //= openspec/changes/integrate-owlffer-companions/specs/companion-feedback/spec.md#requirement-panel-acknowledgement
  //# The Chrome panel SHALL show the saved expression only after a confirmed save of the current listing and retain its text confirmation.
  const reason = actionReason(loading, snapshot, needsConfirmation, busy)
  const announcement = pageStatus(loading, error, job)
  const { connected, ready, canAutofill } = reviewAccess(snapshot, needsConfirmation)
  const showJob = section === 'Job'
  return (
    <main className="panel" onClickCapture={guardSession} onChangeCapture={guardSession}>
      <div className="panel-scroll">
        <header>
          <h1 ref={root} className="brand" tabIndex={-1} id="panel-heading">
            <Owlffer mood={feedback} size={32} playOnce={feedback !== 'calm'} />
            <strong>
              Offer<span>Plus</span>
            </strong>
          </h1>
          <Account
            connected={account}
            canConnect={Boolean(snapshot || reconnect || sessionExpired)}
            busy={busy}
            disconnect={() =>
              void act(async () => {
                await send({ type: 'disconnect' })
                await refresh('account')
              })
            }
          />
        </header>
        {reconnect && !account && (
          <div className="notice">
            <p>Reconnect OfferPlus to keep saving jobs.</p>
            <button id="connect" disabled={busy} onClick={() => act(connect)}>
              Reconnect
            </button>
          </div>
        )}
        <small id="section-keys">
          Click the section you want. For keyboard use, press F6 as needed, then Tab until a section has
          a visible outline. Then use J, R or A. If no outline appears, do not type.
        </small>
        <span hidden id="connection-details">
          Go to the connection details and consent button.
        </span>
        <Tabs selected={section} select={select} />
        <div
          ref={notice}
          id={error ? 'review-error' : undefined}
          className={error ? 'notice' : 'announcements'}
          tabIndex={-1}
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          {announcement}
          {!error && saved && ' Saved.'}
          {!error && checks && ' ' + historyText(checks.history)}
        </div>
        <div
          role="tabpanel"
          id="current-section"
          aria-labelledby={'section-' + sections.indexOf(section)}
          tabIndex={0}
        >
          {workspace.inWorkspace ? (
            <section>
              <h2>Review in ResumeGPT</h2>
              {workspace.context && <p>{jobName(workspace.context)}</p>}
              {workspace.sharedLabel && <p>Working version · {workspace.sharedLabel}</p>}
              <p>
                Choose a version or edit your draft. Choose “Share summary and return to job” under Resume
                versions to come back.
              </p>
              <button disabled={busy} onClick={() => act(workspace.back)}>
                Back to job without sharing
              </button>
            </section>
          ) : (
            <>
              {loading && (
                <p>
                  {snapshot?.listing.waiting
                    ? 'Waiting for updated job details…'
                    : 'Reading this page…'}
                </p>
              )}
              {waitTimedOut && (
                <Recovery
                  key={snapshot?.key}
                  snapshot={snapshot}
                  previous={previous.current}
                  draft={recovery}
                  busy={busy}
                  retry={() => void refresh('retry', snapshot?.tabId)}
                  accept={(listing) => {
                    if (!snapshot?.form || !snapshot.listing.formRequisition) return
                    discard(snapshot.tabId)
                    recovery.current = undefined
                    setJob(listing)
                    setNeedsConfirmation(false)
                    setDeadline(undefined)
                    setSection('Autofill')
                  }}
                />
              )}
              {retrySave && !busy && !error && <p>Save unconfirmed. Retry Save job to check first.</p>}
              {!apiOrigin() && (
                <p>Review job details locally. Install the connected build to sign in and save jobs.</p>
              )}
              {job && snapshot && (
                <>
                  {showJob && (
                    <>
                      <JobHeading job={job} heading={heading} id="job-title" />
                      {needsConfirmation && (
                        <div className="notice" id="changed-job" role="alert" tabIndex={-1}>
                          Check the employer, role and requisition before confirming this job.
                        </div>
                      )}
                      <details open={needsConfirmation} className="details">
                        <summary>Edit job details</summary>
                        {(['title', 'company'] as const).map((field) => (
                          <label key={field}>
                            {field === 'title' ? 'Job title' : 'Employer'}
                            <input
                              disabled={busy}
                              maxLength={300}
                              value={job[field]}
                              placeholder="Enter manually"
                              onChange={(e) => {
                                revision.current++
                                reset()
                                setFailure('')
                                workspace.clear()
                                discard(snapshot.tabId)
                                setNeedsConfirmation(true)
                                setJob({ ...job, [field]: e.target.value })
                              }}
                            />
                          </label>
                        ))}
                      </details>
                      <p className="url" title={job.link}>
                        {job.link}
                      </p>
                      <p>
                        Listing sponsorship <b>{job.sponsorship}</b>
                      </p>
                      {checks && <Results checks={checks} job={job} />}
                      {needsConfirmation && (
                        <>
                          <button
                            disabled={!valid || busy}
                            onClick={() => {
                              previous.current = { snapshot, job }
                              pendingConfirmation.current = false
                              setNeedsConfirmation(false)
                              heading.current?.focus()
                            }}
                          >
                            Confirm this job
                          </button>
                          <button onClick={() => void refresh('tab')}>Cancel</button>
                        </>
                      )}

                      {ready && !similar && (
                        <ApplicationControls
                          {...{ saved, checks, confirming, review, date, setDate, busy }}
                          setConfirming={applicationPrompt}
                          record={() => void act(() => execute('record'))}
                        />
                      )}
                      {ready && similar && (
                        <div className="notice" id="similar-job" tabIndex={-1} role="alert">
                          <h2>Similar application found</h2>
                          <p>
                            The role and employer match another application. Compare the requisition before
                            continuing.
                          </p>
                          <a
                            href={web + '/edit/' + checks?.history.possible_id}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Open existing application ↗
                          </a>
                          <button
                            className="secondary"
                            disabled={busy}
                            onClick={() => {
                              intent.current = 'resume-title'
                              setSimilarReviewed(true)
                              setSection('Résumé')
                            }}
                          >
                            Use this separate posting
                          </button>
                          <button className="quiet" onClick={reset}>
                            Cancel
                          </button>
                        </div>
                      )}
                    </>
                  )}
                  {section === 'Résumé' && ready && (
                    <ResumeSection
                      {...{ summary, busy, checks, review }}
                      similar={Boolean(similar)}
                      available={Boolean(workspace.available)}
                      canReview={Boolean(canReview)}
                      change={setReview}
                      cancel={cancelReview}
                      approve={() => void act(tailor)}
                      begin={() =>
                        void act(async () => {
                          setReview(await send<string>({ type: 'review', key, job: fields(job) }))
                        })
                      }
                      focus={(action) => void act(() => workspace.focus(action))}
                    />
                  )}
                  {section === 'Autofill' && (
                    <>
                      <JobHeading job={job} heading={heading} />
                      {(!job.title.trim() || !job.company.trim()) && (
                        <div className="notice" id="autofill-job-details">
                          <h3>Enter job details</h3>
                          <p>Add the job title and employer before autofilling this form.</p>
                          <button
                            className="secondary"
                            disabled={busy}
                            onClick={() => setSection('Job')}
                          >
                            Enter job details
                          </button>
                        </div>
                      )}
                      {!snapshot.form && (
                        <p>
                          {snapshot.applyPage
                            ? "OfferPlus can't fill this form yet. Fill it in on the employer's site."
                            : 'Open an application form to autofill.'}
                        </p>
                      )}
                      {canAutofill && snapshot.connection && snapshot.form && (
                        <Autofill
                          key={snapshot.key}
                          drafts={drafts.current}
                          snapshot={snapshot}
                          job={job}
                          paused={busy}
                          current={() => revision.current === activeRevision}
                        />
                      )}
                    </>
                  )}
                  {!showJob && connected && needsConfirmation && <p>Confirm this listing in Job first.</p>}
                </>
              )}
              {!account && (snapshot || sessionExpired) && apiOrigin() && !reconnect && (
                <>
                  <p>
                    Check or save shares the title, employer, site and link with OfferPlus. A description
                    is sent only if you review and approve it.
                  </p>
                  <button disabled={busy} id="connect" onClick={() => act(connect)}>
                    Connect OfferPlus
                  </button>
                </>
              )}
              {feedback === 'wink' && <output>OfferPlus connected.</output>}
              {busy && <output>Working…</output>}
            </>
          )}
        </div>
      </div>
      {showJob && !workspace.inWorkspace && (
        <footer>
          {reason && <small>{reason}</small>}
          <button disabled={!!reason || !valid || confirming} onClick={() => act(() => execute('check'))}>
            {checks ? 'Refresh checks' : 'Check job'}
          </button>
          {saved ? (
            <output id="saved-state" tabIndex={-1}>
              Saved ✓
            </output>
          ) : (
            <button disabled={!!reason || !valid} onClick={() => act(() => execute('save'))}>
              Save job
            </button>
          )}
        </footer>
      )}
    </main>
  )
}

function reviewAccess(snapshot: Snapshot | undefined, needsConfirmation: boolean) {
  const connected = snapshot?.connected
  const ready = connected && !needsConfirmation && !snapshot.listing.waiting && !snapshot.listing.formRequisition
  const canAutofill = ready || (connected && !needsConfirmation && snapshot.listing.formRequisition)
  return { connected, ready, canAutofill }
}

function JobHeading({
  job,
  heading,
  id,
}: Readonly<{ job: Listing; heading: React.Ref<HTMLHeadingElement>; id?: string }>) {
  return (
    <div className="job-heading">
      <small>
        {job.platform === 'JobPosting' ? 'Job listing' : job.platform}
        {job.externalId && ' · Req. ' + job.externalId}
      </small>
      <h2 id={id} ref={heading} tabIndex={-1}>
        {job.title || 'Review this job'}
      </h2>
      <b>{job.company || 'Employer missing'}</b>
    </div>
  )
}

type RecoveryDraft = { key: string; title: string; company: string }
function Recovery({
  snapshot,
  draft,
  previous,
  busy,
  retry,
  accept,
}: Readonly<{
  snapshot?: Snapshot
  draft: React.RefObject<RecoveryDraft | undefined>
  previous?: { snapshot: Snapshot; job: Listing }
  busy: boolean
  retry: () => void
  accept: (job: Listing) => void
}>) {
  const heading = useRef<HTMLHeadingElement>(null)
  //= openspec/changes/harden-chrome-autofill/specs/chrome-application-context/spec.md#requirement-incomplete-workday-evidence
  //# The panel SHALL offer local confirmation for consistent incomplete Workday forms within the original five seconds without treating a URL hint as a verified listing.
  const [title, setTitle] = useState(draft.current?.title ?? snapshot?.listing.title ?? '')
  const [company, setCompany] = useState(draft.current?.company ?? snapshot?.listing.company ?? '')
  useLayoutEffect(() => {
    if (!draft.current) heading.current?.focus()
    if (snapshot) draft.current = { key: snapshot.key, title, company }
  }, [draft, snapshot, title, company])
  const listing = snapshot?.listing
  const requisition = snapshot?.form && listing?.formRequisition
  const prior =
    requisition &&
    previous?.snapshot.tabId === snapshot.tabId &&
    previous.snapshot.windowId === snapshot.windowId &&
    previous.snapshot.connection === snapshot.connection &&
    canOfferPrior(previous.job, listing)
      ? previous.job
      : undefined
  let prompt = 'Job details unavailable'
  if (requisition) prompt = prior ? 'Is this form for the same job?' : 'Enter job details'
  return (
    <div className="notice" role="alert">
      <h2 ref={heading} tabIndex={-1}>
        {prompt}
      </h2>
      {prior && (
        <>
          <p>{jobName(prior)}</p>
          <button disabled={busy} onClick={() => accept(prior)}>Use this job</button>
        </>
      )}
      {!prior && requisition && (
        <>
          <p>Workday · Req. {requisition}</p>
          <label>
            Job title{' '}
            <input disabled={busy} maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label>
            Employer{' '}
            <input disabled={busy} maxLength={300} value={company} onChange={(e) => setCompany(e.target.value)} />
          </label>
          <button
            disabled={busy || !title.trim() || !company.trim()}
            onClick={() => accept({
              title: title.trim(),
              company: company.trim(),
              link: listing.link,
              platform: listing.platform,
              externalId: requisition,
              sponsorship: 'Not stated',
            })}
          >
            Confirm this job
          </button>
        </>
      )}
      {!requisition && (
        <p>
          {snapshot?.applyPage && listing?.formRequisition
            ? "OfferPlus can't fill this form yet. Fill it in on the employer's site."
            : 'Check the job on the page and try again.'}
        </p>
      )}
      <button className="secondary" disabled={busy} onClick={retry}>Try again</button>
    </div>
  )
}

function jobName(job: Listing) {
  return [job.title, job.company, job.externalId].filter(Boolean).join(' · ')
}

function ResumeSection({
  summary,
  busy,
  checks,
  review,
  similar,
  available,
  canReview,
  change,
  cancel,
  approve,
  begin,
  focus,
}: Readonly<{
  summary?: PanelSummary
  busy: boolean
  checks?: Checks
  review?: string
  similar: boolean
  available: boolean
  canReview: boolean
  change: (text: string) => void
  cancel: () => void
  approve: () => void
  begin: () => void
  focus: (action: WorkspaceAction) => void
}>) {
  return (
    <>
      <h2 id="resume-title" tabIndex={-1}>
        Résumé
      </h2>
      <a href={web + '/resumegpt'} target="_blank" rel="noreferrer">
        Open full ResumeGPT editor ↗
      </a>
      {similar && <p>Review the similar application in Job first.</p>}
      {!checks && !available && <p>Check this job before opening its private workspace.</p>}
      {checks?.history.state && <p>Refresh checks to verify the destination.</p>}
      {available && (
        <WorkspaceControls
          summary={summary}
          busy={busy}
          applied={Boolean(checks?.history.application_id)}
          focus={focus}
        />
      )}
      {!available && review === undefined && (
        <button id="begin-review" disabled={busy || !canReview} onClick={begin}>
          Tailor in ResumeGPT
        </button>
      )}
      {review !== undefined && (
        <ReviewDescription value={review} busy={busy} change={change} approve={approve} cancel={cancel} />
      )}
    </>
  )
}
function actionReason(
  loading: boolean,
  snapshot: Snapshot | undefined,
  confirmation: boolean,
  busy: boolean,
) {
  if (loading) return 'Reading this page…'
  if (!snapshot) return 'Page access required.'
  if (!snapshot.connected) return 'Connect to check or save.'
  if (snapshot.listing.waiting || snapshot.listing.formRequisition) return 'Check and Save need verified job details.'
  if (confirmation) return 'Confirm this job first.'
  return busy ? 'Working…' : ''
}
function pageStatus(loading: boolean, error: string, job?: Listing) {
  if (error) return error
  if (loading) return 'Reading this page…'
  return job ? 'Page access granted. ' + jobName(job) : ''
}
function captureError(error: unknown) {
  return error instanceof Error ? error.message : 'Open a job listing to review it.'
}
function defaultSection(snapshot: Snapshot): Section {
  if (snapshot.form && snapshot.listing.title.trim() && snapshot.listing.company.trim())
    return 'Autofill'
  return 'Job'
}
function sameDocument(before: Snapshot | undefined, next: Snapshot) {
  return before?.documentId === next.documentId && before?.listing.link === next.listing.link
}
function verifiedPage(
  reply: { value?: Snapshot; error?: string } | undefined,
  windowId: number | undefined,
  id: number | undefined,
  reason: string,
  drafts: Drafts,
) {
  const next = reply?.value
  if (
    !next ||
    (next.windowId !== undefined && next.windowId !== windowId) ||
    (id !== undefined && next.tabId !== id)
  ) {
    if (id !== undefined) drafts.delete(id)
    const access = 'Click the OfferPlus icon in the toolbar to read this page.'
    if (reply?.error === access && reason !== 'toolbar') throw new Error(access)
    throw new Error('OfferPlus can’t read this page. Open a job listing to review it.')
  }
  const saved = drafts.get(next.tabId)
  if (saved && (saved.key !== next.key || saved.review.expires <= Date.now() || !next.form))
    drafts.delete(next.tabId)
  return next
}
