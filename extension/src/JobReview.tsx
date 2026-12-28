import { useWorkspace } from './useWorkspace'
import React, { useEffect, useRef, useState } from 'react'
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
    <dl>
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
  const reviewButton = useRef<HTMLButtonElement>(null)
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
      if (revision.current === rev) setError(e instanceof Error ? e.message : 'Retry this action.')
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
    if (panel) requestAnimationFrame(() => heading.current?.focus())
  }
  usePanel(panel, snapshot, receive, pause)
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
    requestAnimationFrame(() => reviewButton.current?.focus())
  }
  const valid = job?.title.trim() && job?.company.trim()
  const key = snapshot?.key ?? ''
  const similar = panel && checks?.history.possible_id && !checks.history.application_id && !similarReviewed
  const canReview = valid && !confirming && !similar && (!panel || (checks && !checks.history.state))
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
    reset()
    if (panel) await workspace.open(params)
    else await chrome.tabs.create({ url: web + '/resumegpt?' + params })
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
      if (rev === revision.current) {
        setChecks(result)
        setSaved(result.history.saved_id ?? '')
      }
    } else if (type === 'save') {
      const result = await send<{ id: string }>({ type, ...payload })
      if (!result.id) throw new Error('Save unconfirmed. Retry.')
      if (rev !== revision.current) return
      setSaved(result.id)
      setChecks((prev) => prev && { ...prev, history: { ...prev.history, saved_id: result.id } })
      setFeedback('saved')
    } else {
      const submitted = new Date(date + 'T00:00:00').toISOString()
      const result = await send<{ id: number }>({ type, ...payload, id: saved, submitted, confirmed: true })
      if (!Number.isSafeInteger(result.id) || result.id <= 0)
        throw new Error('Application unconfirmed. Check again.')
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
      {!panel && snapshot && job && (
        <button disabled={busy} onClick={() => act(() => openPanel(snapshot, job.title, job.company))}>
          Open side panel
        </button>
      )}
      {panel && !snapshot && workspace.inWorkspace && (
        <section>
          <h1>Review in ResumeGPT</h1>
          <p>
            Choose a version or edit your draft. Use “Share summary and return to job” under Resume versions to
            come back.
          </p>
        </section>
      )}
      {panel && !snapshot && !workspace.inWorkspace && (
        <section>
          <h1>Review the active tab</h1>
          {previous.current && <p>Previous job · {jobName(previous.current.job)}</p>}
          <p>
            Open a job listing, then review it here. If access is unavailable, open the OfferPlus toolbar popup on
            that tab.
          </p>
          <button disabled={busy} onClick={() => act(refresh)}>
            Review current tab
          </button>
        </section>
      )}
      {!apiOrigin() && <p>Review job details locally. Install the connected build to sign in and save jobs.</p>}
      {job && snapshot && (
        <>
          <div className="job-heading">
            <small>
              {job.platform} {job.externalId && ' · ' + (panel ? 'Req. ' : '') + job.externalId}
            </small>
            <h1 ref={heading} tabIndex={-1}>
              {panel ? job.title || 'Review this job' : 'Review this job'}
            </h1>
            {panel && <b>{job.company || 'Employer missing'}</b>}
          </div>
          {panel && needsConfirmation && (
            <div className="notice">
              <h2>Confirm the job</h2>
              {previous.current && <p>Previous job · {jobName(previous.current.job)}</p>}
              <p>Check the employer, role and posting below. No prior results will be reused.</p>
            </div>
          )}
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
                <output>
                  <small>Saved ✓</small>
                </output>
              )}
              {similar && (
                <div className="notice">
                  <h2>Similar application found</h2>
                  <p>Review the history link above. Continue only if this is a separate posting.</p>
                  <button disabled={busy} onClick={() => setSimilarReviewed(true)}>
                    Use this separate posting
                  </button>
                </div>
              )}
              {!similar && (
                <>
                  {panel && <h2>Résumé</h2>}
                  {panel && !checks && !workspace.available && (
                    <p>Check this job before opening its private workspace.</p>
                  )}
                  {panel && checks?.history.state && <p>Refresh checks to verify the destination.</p>}
                  {workspace.available ? (
                    <>
                      {summary ? (
                        <>
                          <dl>
                            <div>
                              <dt>Selected</dt>
                              <dd>
                                {summary.label} {summary.selected && ' · ' + summary.selected.slice(0, 8)}
                              </dd>
                            </div>
                            <div>
                              <dt>Linked</dt>
                              <dd>{summary.linked?.slice(0, 8) ?? 'No version linked'}</dd>
                            </div>
                            <div>
                              <dt>Confirmed file</dt>
                              <dd>
                                {summary.confirmed
                                  ? 'Event ' +
                                    summary.confirmed.slice(0, 8) +
                                    ' · version ' +
                                    summary.confirmedVersion?.slice(0, 8)
                                  : 'No verified file'}
                              </dd>
                            </div>
                          </dl>
                          <h2>
                            Keyword coverage · {summary.coverage === null ? 'Unavailable' : summary.coverage + '%'}
                          </h2>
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
                      <button disabled={busy} onClick={() => act(() => workspace.focus('preview'))}>
                        Preview résumé
                      </button>
                      <button disabled={busy} onClick={() => act(() => workspace.focus('switch'))}>
                        Switch version
                      </button>
                      <button disabled={busy} onClick={() => act(() => workspace.focus('tailor'))}>
                        Tailor in ResumeGPT
                      </button>
                      <button disabled={busy} onClick={() => act(() => workspace.focus('evidence'))}>
                        Requirements and evidence
                      </button>
                      {checks?.history.application_id && (
                        <button disabled={busy} onClick={() => act(() => workspace.focus('history'))}>
                          Review submission history
                        </button>
                      )}
                    </>
                  ) : review === undefined ? (
                    <button
                      ref={reviewButton}
                      disabled={busy || !canReview}
                      onClick={() =>
                        act(async () => {
                          setReview(await send<string>({ type: 'review', key, job: fields(job) }))
                        })
                      }
                    >
                      {panel ? 'Tailor in ResumeGPT' : 'Use description in ResumeGPT'}
                    </button>
                  ) : (
                    <div
                      className="review"
                      onKeyDown={(event) => {
                        if (event.key === 'Escape' && !busy) cancelReview()
                      }}
                    >
                      <label>
                        Review description
                        <textarea
                          autoFocus
                          rows={5}
                          maxLength={20000}
                          disabled={busy}
                          value={review}
                          placeholder="Paste the job description"
                          onChange={(e) => setReview(e.target.value)}
                        />
                      </label>
                      <p>
                        Approval saves this job and sends only the reviewed description and listing details to
                        OfferPlus. Text replaces the saved description. Leave blank to keep it.
                      </p>
                      <button disabled={busy} onClick={() => act(tailor)}>
                        Approve and open ResumeGPT
                      </button>
                      <button disabled={busy} onClick={cancelReview}>
                        Cancel transfer
                      </button>
                    </div>
                  )}
                  {saved && !checks && <p>Check the job before recording an application.</p>}
                  {saved &&
                    checks &&
                    !checks.history.application_id &&
                    !checks.history.state &&
                    !confirming &&
                    review === undefined && (
                      <button disabled={busy} onClick={() => setConfirming(true)}>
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
                      <button
                        disabled={!date || busy || date > dateInput()}
                        onClick={() => act(() => execute('record'))}
                      >
                        Confirm I applied
                      </button>
                      <button disabled={busy} onClick={() => setConfirming(false)}>
                        Cancel
                      </button>
                    </div>
                  )}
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
      {error && !workspace.inWorkspace && <p role="alert">{error}</p>}
      {!panel && !job && !busy && <button onClick={() => act(refresh)}>Try again</button>}
    </main>
  )
}
function jobName(job: Listing) {
  return [job.title, job.company, job.externalId].filter(Boolean).join(' · ')
}
