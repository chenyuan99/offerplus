import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { apiOrigin, web, fields, type Message, type Checks, type Snapshot, type Listing } from '../../src/contracts.ts'
import { Owlffer } from '../../../frontend/src/components/Owlffer'
import './style.css'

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

function Popup() {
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
  function reset() {
    setReview(undefined)
    setChecks(undefined)
    setSaved('')
    setFeedback('calm')
    setConfirming(false)
  }
  async function send<T>(message: Message): Promise<T> {
    const reply = await chrome.runtime.sendMessage(message)
    if (reply?.error) {
      if (reply.disconnected) {
        reset()
        setSnapshot((prev) => prev && { ...prev, connected: false })
      }
      throw new Error(reply.error)
    }
    if (!reply) throw new Error('Result unconfirmed. Retry safely.')
    return reply.value
  }
  async function act(fn: () => Promise<unknown>) {
    setBusy(true)
    setFeedback('calm')
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Retry this action.')
    } finally {
      setBusy(false)
    }
  }
  async function refresh() {
    const next = await send<Snapshot>({ type: 'capture' })
    revision.current++
    reset()
    setSnapshot(next)
    setJob(next.listing)
    return next.connected
  }
  //= openspec/changes/integrate-owlffer-discovery/specs/discovery-feedback/spec.md#requirement-connection-feedback
  //# The Chrome popup SHALL wink only after an explicit connection succeeds and a fresh capture confirms the session.
  async function connect() {
    await send({ type: 'connect' })
    if (await refresh()) setFeedback('wink')
  }
  useEffect(() => {
    void act(refresh)
  }, [])
  // While the popup is visible, invalidate stale previews without uploading anything.
  useEffect(() => {
    if (!snapshot || busy) return
    let live = true
    const timer = setInterval(async () => {
      try {
        const next = await send<Snapshot>({ type: 'capture' })
        if (live && next.key !== snapshot.key) {
          reset()
          setJob(next.listing)
          setSnapshot(next)
          setError('Listing or session changed. Review again.')
        }
      } catch {
        if (live) {
          reset()
          setSnapshot(undefined)
          setJob(undefined)
          setError('Reopen the listing to continue.')
        }
      }
    }, 2000)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [snapshot, busy])
  const valid = job?.title.trim() && job?.company.trim()
  const key = snapshot?.key ?? ''
  async function tailor() {
    if (!job || !valid || review === undefined) return
    const result = await send<{ applicationId?: number; savedJobId?: string }>({
      type:'tailor', key, job:fields(job), reviewed:review, confirmed:true,
    })
    const params = new URLSearchParams()
    if(result.applicationId) params.set('applicationId',String(result.applicationId))
    else if(result.savedJobId) params.set('savedJobId',result.savedJobId)
    else throw new Error('Review the listing again.')
    await chrome.tabs.create({ url:web + '/resumegpt?' + params })
    reset()
  }
  async function execute(type: 'check' | 'save' | 'record') {
    if (!job || !valid) return
    const payload = { job: fields(job), key }
    const rev = revision.current
    if (type === 'check') {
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
      setFeedback('saved')
    } else {
      const submitted = new Date(date + 'T00:00:00').toISOString()
      const result = await send<{ id: number }>({ type, ...payload, id: saved, submitted, confirmed: true })
      setChecks((prev) => prev && { ...prev, history: { application_id: result.id } })
      setConfirming(false)
    }
  }
  //= openspec/changes/integrate-owlffer-companions/specs/companion-feedback/spec.md#requirement-popup-acknowledgement
  //# The Chrome popup SHALL show the saved expression only after a confirmed save of the current listing and retain its text confirmation.
  return (
    <main>
      <header>
        <div className="brand">
          <Owlffer mood={feedback} size={32} playOnce={feedback !== 'calm'} />
          <strong>
            Offer<span>Plus</span>
          </strong>
        </div>
        <AccountLink />
      </header>
      {!apiOrigin() && <p>Review job details locally. Install the connected build to sign in and save jobs.</p>}
      {job && snapshot && (
        <>
          <small>
            {job.platform} {job.externalId && ' · ' + job.externalId}
          </small>
          <h1>Review this job</h1>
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
                  setJob({ ...job, [field]: e.target.value })
                }}
              />
            </label>
          ))}
          <p className="url" title={job.link}>
            {job.link}
          </p>
          <p>
            Listing sponsorship <b>{job.sponsorship}</b>
          </p>
          {checks && <Results checks={checks} job={job} />}
          {snapshot.connected && (
            <section>
              <button disabled={busy || !valid} onClick={() => act(() => execute('check'))}>
                {checks ? 'Refresh checks' : 'Check job'}
              </button>
              {review === undefined ? <button disabled={busy || !valid} onClick={()=>act(async()=>{
                setReview(await send<string>({type:'review',key,job:fields(job)}))
              })}>Use description in ResumeGPT</button> : <>
                <label>Review description<textarea rows={5} maxLength={20000} disabled={busy} value={review} onChange={e=>setReview(e.target.value)}/></label>
                <p>Approval saves this job and sends the text above to OfferPlus for ResumeGPT. Leave it blank to keep any saved description.</p>
                <button disabled={busy} onClick={()=>act(tailor)}>Approve and open ResumeGPT</button>
                <button disabled={busy} onClick={()=>setReview(undefined)}>Cancel transfer</button>
              </>}
              {!saved ? (
                <button disabled={busy || !valid} onClick={() => act(() => execute('save'))}>
                  Save job
                </button>
              ) : (
                <output><small>Saved ✓</small></output>
              )}
              {saved && !checks && <p>Check the job before recording an application.</p>}
              {saved && checks && !checks.history.application_id && !checks.history.state && !confirming && (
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
          {!snapshot.connected && apiOrigin() && (
            <>
              <p>
                Check or save shares the title, employer, site and link with OfferPlus. A description is
                sent only if you review and approve it.
              </p>
              <button
                disabled={busy}
                onClick={() => act(connect)}
              >
                Connect OfferPlus
              </button>
            </>
          )}
        </>
      )}
      {feedback === 'wink' && <output>OfferPlus connected.</output>}
      {busy && <output>Working…</output>}
      {error && <p role="alert">{error}</p>}
      {!job && !busy && <button onClick={() => act(refresh)}>Try again</button>}
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<Popup />)
