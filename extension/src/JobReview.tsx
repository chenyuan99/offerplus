import type { PanelSummary, WorkspaceAction } from '../../frontend/src/services/panelSummary.ts'
import { Autofill } from './Autofill'
import { useWorkspace } from './useWorkspace'
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { openPanel, samePosting, usePanel } from './usePanel'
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
                {summary.confirmedVersion && !summary.confirmed && <small>Version only · no confirmed file</small>}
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

function ChangeNotice({ before, job }: Readonly<{ before?: Listing; job: Listing }>) {
  const differences = (['externalId', 'company', 'title'] as const).filter(
    (key) => before && before[key] !== job[key],
  )
  const field = { externalId: 'Requisition', company: 'Employer', title: 'Role' }
  return (
    <div id="changed-job" role="alert" tabIndex={-1} className="notice">
      <h2>Confirm the job</h2>
      {before &&
        differences.map((key) => (
          <p key={key}>
            {field[key]} changed · {before[key] || 'Unknown'} → {job[key] || 'Unknown'}
          </p>
        ))}
      {before && differences.length === 0 && <p>Different listing or tab · {jobName(before)}</p>}
      <p>Check the employer, role and posting. No prior results will be reused.</p>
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
  panel: boolean,
  job: Listing | undefined,
  checks: Checks | undefined,
  similarReviewed: boolean,
  confirming: boolean,
) {
  const valid = job?.title.trim() && job?.company.trim()
  const similar = panel && checks?.history.possible_id && !checks.history.application_id && !similarReviewed
  const canReview = valid && !confirming && !similar && (!panel || (checks && !checks.history.state))
  return { valid, similar, canReview }
}

function WaitingForJob({
  workspace,
  busy,
  previous,
  refresh,
  back,
}: Readonly<{
  workspace: ReturnType<typeof useWorkspace>
  busy: boolean
  previous?: Listing
  refresh: () => void
  back: () => void
}>) {
  return (
    <>
      {' '}
      {workspace.inWorkspace && (
        <section>
          <h1>Review in ResumeGPT</h1>
          {workspace.context && (
            <p>
              <b>{jobName(workspace.context)}</b>
            </p>
          )}
          {workspace.sharedLabel && <p>Working version · {workspace.sharedLabel}</p>}
          <p>
            Choose a version or edit your draft. Use “Share summary and return to job” under Resume versions to
            come back.
          </p>
          <button disabled={busy} onClick={back}>
            Back to job without sharing
          </button>
        </section>
      )}
      {!workspace.inWorkspace && (
        <section>
          <h1 id="active-tab" tabIndex={-1}>
            Review the active tab
          </h1>
          {previous && <p>Previous job · {jobName(previous)}</p>}
          <p>
            Open a job listing, then review it here. If access is unavailable, open the OfferPlus toolbar popup on
            that tab.
          </p>
          <button disabled={busy} onClick={refresh}>
            Review current tab
          </button>
        </section>
      )}
    </>
  )
}

function AccountLink() {
  if (!apiOrigin()) return <small>Offline preview</small>
  return (
    <a href={web + '/saved-jobs'} target="_blank" rel="noreferrer">
      Saved jobs ↗
    </a>
  )
}

//= openspec/changes/add-job-side-panel/specs/job-side-panel/spec.md#requirement-explicit-panel-access
//# The extension SHALL offer an explicitly opened side panel with keyboard-accessible job checks and saving while retaining the toolbar popup.
export function JobReview({ panel }: Readonly<{ panel: boolean }>) {
  const previous = useRef<{ snapshot: Snapshot; job: Listing } | undefined>(undefined)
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
  const [error, setError] = useState('')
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
  const workspace = useWorkspace(
    panel,
    snapshot,
    job,
    (pair, fresh) => {
      receive({ snapshot: pair.snapshot, title: pair.job.title, company: pair.job.company })
      setNeedsConfirmation(false)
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
    if (revision.current !== rev) throw new Error('Context changed.')
    if (reply?.error) {
      if (panel && (reply.disconnected || /changed|access/i.test(reply.error))) {
        pause(reply.error, reply.disconnected || /account/i.test(reply.error))
      } else if (reply.disconnected) {
        reset()
        setSnapshot((prev) => prev && { ...prev, connected: false })
      }
      throw new Error(reply.error)
    }
    if (!reply) throw new Error('Result unconfirmed. Retry safely.')
    return reply.value
  }
  async function act(fn: () => Promise<unknown>) {
    const rev = revision.current
    setBusy(true)
    setFeedback('calm')
    setError('')
    try {
      await fn()
    } catch (e) {
      if (revision.current === rev) {
        intent.current = 'review-error'
        setError(e instanceof Error ? e.message : 'Retry this action.')
      }
    } finally {
      if (revision.current === rev) setBusy(false)
    }
  }
  function pause(message: string, forget = false) {
    revision.current++
    if (forget) {
      previous.current = undefined
      workspace.clear()
    }
    reset()
    setSnapshot(undefined)
    setJob(undefined)
    setBusy(false)
    intent.current = message ? 'review-error' : 'active-tab'
    setError(message)
  }
  function receive({ snapshot: next, title, company }: { snapshot: Snapshot; title?: string; company?: string }) {
    revision.current++
    reset()
    setBusy(false)
    setError('')
    if (previous.current?.snapshot.connection !== next.connection) previous.current = undefined
    const prior = previous.current
    const same = prior && samePosting(prior.snapshot, next)
    const listing = { ...next.listing }
    if (same) {
      listing.title = prior.job.title
      listing.company = prior.job.company
    }
    if (title && title !== next.listing.title) listing.title = title
    if (company && company !== next.listing.company) listing.company = company
    const confirm =
      panel &&
      (Boolean(prior && !same) ||
        !next.listing.title ||
        !next.listing.company ||
        !next.listing.externalId ||
        listing.title !== next.listing.title ||
        listing.company !== next.listing.company)
    workspace.review(next, listing)
    setNeedsConfirmation(confirm)
    setSnapshot(next)
    setJob(listing)
    if (!confirm) previous.current = { snapshot: next, job: listing }
    if (panel) intent.current = confirm ? 'changed-job' : 'job-title'
  }
  usePanel(panel, snapshot ?? workspace.expiry, receive, pause)
  async function refresh() {
    const next = await send<Snapshot>({ type: 'capture' })
    receive({ snapshot: next })
    return next.connected
  }
  //= openspec/changes/integrate-owlffer-discovery/specs/discovery-feedback/spec.md#requirement-connection-feedback
  //# The Chrome popup SHALL wink only after an explicit connection succeeds and a fresh capture confirms the session.
  async function connect() {
    await send({ type: 'connect' })
    if (await refresh()) setFeedback('wink')
  }
  useEffect(() => {
    if (!panel) void act(refresh)
  }, [panel])
  function cancelReview() {
    setReview(undefined)
    intent.current = 'begin-review'
  }
  const key = snapshot?.key ?? ''
  const { valid, similar, canReview } = eligibility(panel, job, checks, similarReviewed, confirming)
  async function tailor() {
    if (!job || !canReview || review === undefined) return
    const result = await send<{ applicationId?: number; savedJobId?: string }>({
      type: 'tailor',
      key,
      job: fields(job),
      reviewed: review,
      confirmed: true,
      expected: panel && checks ? destination(checks.history) : undefined,
    })
    const params = workspaceTarget(result)
    reset()
    if (panel) await workspace.open(params)
    else await chrome.tabs.create({ url: web + '/resumegpt?' + params })
  }
  function presentChecks(result: Checks) {
    intent.current =
      panel && result.history.possible_id && !result.history.application_id ? 'similar-job' : 'job-checks'
    setChecks(result)
    setSaved(result.history.saved_id ?? '')
  }
  async function execute(type: 'check' | 'save' | 'record') {
    if (!job || !valid || needsConfirmation) return
    const payload = { job: fields(job), key }
    const rev = revision.current
    workspace.invalidate()
    if (type === 'check') {
      setChecks(undefined)
      setSimilarReviewed(false)
      const result = await send<Checks>({ type, ...payload })
      if (rev === revision.current) presentChecks(result)
    } else if (type === 'save') {
      const result = await send<{ id: string }>({ type, ...payload })
      if (!result.id) throw new Error('Save unconfirmed. Retry.')
      if (rev !== revision.current) return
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
  //= openspec/changes/integrate-owlffer-companions/specs/companion-feedback/spec.md#requirement-popup-acknowledgement
  //# The Chrome popup SHALL show the saved expression only after a confirmed save of the current listing and retain its text confirmation.
  return (
    <main className={panel ? 'panel' : 'popup'}>
      <header>
        <div className="brand">
          <Owlffer mood={feedback} size={32} playOnce={feedback !== 'calm'} />
          <strong>
            Offer<span>Plus</span>
          </strong>
        </div>
        <AccountLink />
      </header>
      {error && !workspace.inWorkspace && (
        <p id="review-error" tabIndex={-1} role="alert">
          {error}
        </p>
      )}
      {!panel && snapshot && job && (
        <button disabled={busy} onClick={() => act(() => openPanel(snapshot, job.title, job.company))}>
          Open side panel
        </button>
      )}
      {panel && !snapshot && (
        <WaitingForJob
          workspace={workspace}
          busy={busy}
          previous={previous.current?.job}
          refresh={() => void act(refresh)}
          back={() => void act(workspace.back)}
        />
      )}
      {!apiOrigin() && <p>Review job details locally. Install the connected build to sign in and save jobs.</p>}
      {job && snapshot && (
        <>
          <div className="job-heading">
            <small>
              {job.platform === 'JobPosting' ? 'Job listing' : job.platform}{' '}
              {job.externalId && ' · ' + (panel ? 'Req. ' : '') + job.externalId}
            </small>
            <h1 id="job-title" ref={heading} tabIndex={-1}>
              {panel ? job.title || 'Review this job' : 'Review this job'}
            </h1>
            {panel && <b>{job.company || 'Employer missing'}</b>}
          </div>
          {panel && needsConfirmation && <ChangeNotice before={previous.current?.job} job={job} />}
          <details open={!panel || needsConfirmation} className="details">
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
                    setError('')
                    workspace.clear()
                    if (panel) setNeedsConfirmation(true)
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
                  setNeedsConfirmation(false)
                  heading.current?.focus()
                }}
              >
                Confirm this job
              </button>
              <button onClick={() => pause('')}>Cancel</button>
            </>
          )}
          {!needsConfirmation && snapshot.connected && (
            <section>
              <button
                disabled={busy || !valid || review !== undefined || confirming}
                onClick={() => act(() => execute('check'))}
              >
                {checks ? 'Refresh checks' : 'Check job'}
              </button>
              {!saved ? (
                <button disabled={busy || !valid} onClick={() => act(() => execute('save'))}>
                  Save job
                </button>
              ) : (
                <output id="saved-state" tabIndex={-1}>
                  <small>Saved ✓</small>
                </output>
              )}
              {similar && (
                <div className="notice" id="similar-job" tabIndex={-1} role="alert">
                  <h2>Similar application found</h2>
                  <p>
                    The role and employer match another application. Compare the requisition before continuing.
                  </p>
                  <a href={web + '/edit/' + checks?.history.possible_id} target="_blank" rel="noreferrer">
                    Open existing application ↗
                  </a>
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => {
                      intent.current = 'resume-title'
                      setSimilarReviewed(true)
                    }}
                  >
                    Use this separate posting
                  </button>
                  <button className="quiet" onClick={() => pause('')}>
                    Cancel
                  </button>
                </div>
              )}
              {!similar && (
                <>
                  {panel && (
                    <h2 id="resume-title" tabIndex={-1}>
                      Résumé
                    </h2>
                  )}
                  {panel && !checks && !workspace.available && (
                    <p>Check this job before opening its private workspace.</p>
                  )}
                  {panel && checks?.history.state && <p>Refresh checks to verify the destination.</p>}
                  {workspace.available && (
                    <WorkspaceControls
                      summary={summary}
                      busy={busy}
                      applied={Boolean(checks?.history.application_id)}
                      focus={(action) => void act(() => workspace.focus(action))}
                    />
                  )}
                  {!workspace.available && review === undefined && (
                    <button
                      id="begin-review"
                      disabled={busy || !canReview}
                      onClick={() =>
                        act(async () => {
                          setReview(await send<string>({ type: 'review', key, job: fields(job) }))
                        })
                      }
                    >
                      {panel ? 'Tailor in ResumeGPT' : 'Use description in ResumeGPT'}
                    </button>
                  )}
                  {review !== undefined && (
                    <ReviewDescription
                      value={review}
                      busy={busy}
                      change={setReview}
                      approve={() => void act(tailor)}
                      cancel={cancelReview}
                    />
                  )}
                  {panel &&
                    !busy &&
                    !confirming &&
                    review === undefined &&
                    valid &&
                    snapshot.connection &&
                    job.externalId &&
                    ['Lever', 'Greenhouse', 'Workday'].includes(job.platform) && (
                      <Autofill key={snapshot.key} snapshot={snapshot} job={job} />
                    )}
                  <ApplicationControls
                    saved={saved}
                    checks={checks}
                    confirming={confirming}
                    review={review}
                    setConfirming={applicationPrompt}
                    date={date}
                    setDate={setDate}
                    busy={busy}
                    record={() => void act(() => execute('record'))}
                  />
                </>
              )}
              <button
                className="quiet"
                disabled={busy}
                onClick={() =>
                  act(async () => {
                    await send({ type: 'disconnect' })
                    await refresh()
                  })
                }
              >
                Disconnect
              </button>
            </section>
          )}
          {!needsConfirmation && !snapshot.connected && apiOrigin() && (
            <>
              <p>
                Check or save shares the title, employer, site and link with OfferPlus. A description is sent only
                if you review and approve it.
              </p>
              <button disabled={busy} onClick={() => act(connect)}>
                Connect OfferPlus
              </button>
            </>
          )}
        </>
      )}
      {feedback === 'wink' && <output>OfferPlus connected.</output>}
      {busy && <output>Working…</output>}

      {!panel && !job && !busy && <button onClick={() => act(refresh)}>Try again</button>}
    </main>
  )
}
function jobName(job: Listing) {
  return [job.title, job.company, job.externalId].filter(Boolean).join(' · ')
}
