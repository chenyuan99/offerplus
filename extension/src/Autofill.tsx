import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Listing, Snapshot } from './contracts'
import { applicationForm, type Field, type Answer } from './applicationForm'
import { approved, proposals, type Row } from './proposals'

type Scope = { token: string; expires: number; grant: string }
type Review = Scope & { rows: Row[]; filename: string }
type Result = { id: string; text: string; index: number; group: string }
const permission = 'Click the OfferPlus icon in the toolbar to read this page.'
const expired = 'Review expired after two minutes. Choose the file again.'
const sessionError = 'Could not verify your account. Reconnect OfferPlus and review again.'

export type Drafts = Map<number, { key: string; review: Review }>
type Context = { drafts?: Drafts; snapshot: Snapshot; job: Listing; paused?: boolean; current?: () => boolean }
const stale = 'Form or session changed. Check the page and review again.'
const unavailable = 'No single supported application form here. Complete this step manually.'

//= openspec/changes/add-reviewed-autofill/specs/reviewed-autofill/spec.md#requirement-bound-approval
//# The extension SHALL require fresh approval after a change of active tab, document, job, form, reviewed answer, grant or account.
async function verify(snapshot: Snapshot, live: () => boolean) {
  const active = () => live() && Date.now() < (snapshot.expires ?? 0)
  if (!active()) throw new Error(stale)
  const reply = await chrome.runtime.sendMessage({ type: 'panelGrant', connection: snapshot.connection })
  const grant = reply?.value?.grantId
  if (!active() || typeof grant !== 'string' || !grant) throw new Error(sessionError)
  const current = await chrome.runtime.sendMessage({ type: 'capture' })
  if (current?.error) throw new Error(permission)
  if (!active() || current?.value?.key !== snapshot.key) throw new Error(stale)
  return grant
}

async function execute(
  snapshot: Snapshot,
  review: Scope,
  operation: { validate?: boolean; answers?: Answer[]; show?: number } = {},
) {
  const { token, expires } = review
  const [injection] = await chrome.scripting.executeScript({
    target: { tabId: snapshot.tabId, documentIds: [snapshot.documentId] },
    func: applicationForm,
    args: [{ token, expires, listing: snapshot.listing, formId: snapshot.formId, ...operation }],
  })
  if (Date.now() >= expires || injection?.frameId !== 0 || injection.documentId !== snapshot.documentId) return null
  return injection.result
}

//= openspec/changes/harden-chrome-autofill/specs/chrome-application-context/spec.md#requirement-live-field-consent
//# Each approved field SHALL require current consent from the reviewing panel for the same connection, grant, job, tab, document and form at execution time.
async function applyApproved(snapshot: Snapshot, draft: Review, live: () => boolean, signal: AbortSignal) {
  const answers = approved(draft.rows)
  const active = () => !signal.aborted && live() && Date.now() < draft.expires
  let next = 0
  let expected: 'authorizeField' | 'confirmField' | undefined = 'authorizeField'
  let channel: chrome.runtime.Port | undefined
  function fromForm(sender?: chrome.runtime.MessageSender) {
    return (
      sender?.id === chrome.runtime.id && sender.frameId === 0 &&
      sender.tab?.id === snapshot.tabId && sender.documentId === snapshot.documentId
    )
  }
  // Keep the panel's lifetime separate from asynchronous replies. Chrome
  // also disconnects this port if the panel closes without running cleanup.
  function connect(port: chrome.runtime.Port) {
    if (channel || port.name !== draft.token || !fromForm(port.sender) || !active()) return
    channel = port
    port.onDisconnect.addListener(revoke)
  }
  function revoke() {
    chrome.runtime.onMessage.removeListener(authorize)
    chrome.runtime.onConnect.removeListener(connect)
    channel?.onDisconnect.removeListener(revoke)
    channel?.disconnect()
    channel = undefined
  }
  function authorize(
    message: { type: string; token: string; index: number },
    sender: chrome.runtime.MessageSender,
    reply: (allowed: boolean) => void,
  ) {
    if (
      !expected || message?.type !== expected || message.token !== draft.token ||
      !fromForm(sender) || !answers[next] || answers[next].index !== message.index || !active()
    ) return false
    // Accept exactly one request and one receipt for each selected index.
    const receipt = expected === 'confirmField'
    expected = undefined
    void verify(snapshot, active).then(
      (grant) => {
        const allowed = Boolean(channel) && grant === draft.grant && active()
        if (allowed) {
          if (receipt) next++
          expected = receipt ? 'authorizeField' : 'confirmField'
        }
        reply(allowed)
      },
      () => reply(false),
    )
    return true
  }
  signal.addEventListener('abort', revoke, { once: true })
  chrome.runtime.onConnect.addListener(connect)
  chrome.runtime.onMessage.addListener(authorize)
  try {
    if (!active()) return null
    return await execute(snapshot, draft, { answers })
  } finally {
    signal.removeEventListener('abort', revoke)
    revoke()
  }
}

async function readProfile(file: File) {
  if (file.size > 10_000_000) return { error: 'This file is larger than 10 MB. Choose a smaller profile.' }
  let raw: string
  try {
    raw = await file.text()
  } catch {
    return { error: 'Could not read that file. Choose another copy.' }
  }
  try {
    const profile = JSON.parse(raw)
    if (!profile || typeof profile !== 'object' || Array.isArray(profile))
      return { error: 'Use one JSON object. See Profile JSON format below.' }
    return { profile }
  } catch {
    return { error: 'Invalid JSON. Check the file against the example below.' }
  }
}

function resultFor(row: Row, index: number, outcome: string): Result {
  const status = row.reason ?? outcome
  let group = 'Do it yourself'
  if (status.includes('check validation') || status.startsWith('Review')) group = 'Needs attention'
  else if (status.startsWith('Skipped')) group = 'Skipped'
  else if (status === 'Changed') group = 'Changed'
  return { id: row.id, index, text: row.label + ' · ' + status, group }
}

function Proposal({ row, update }: Readonly<{ row: Row; update: (row: Row) => void }>) {
  if (row.reason)
    return (
      <p>
        <b>{row.label}</b> · {row.reason}
      </p>
    )
  return (
    <div className="answer">
      <label>
        <input
          type="checkbox"
          checked={row.include}
          onChange={(e) => update({ ...row, include: e.target.checked })}
        />
        {row.existing ? 'Replace existing' : 'Fill'} {row.label}
      </label>
      {row.currentValue && (
        <p>
          On the page · <bdi>{row.currentValue}</bdi>
        </p>
      )}
      <input
        aria-label={row.label}
        autoComplete="off"
        spellCheck={false}
        maxLength={300}
        value={row.value}
        onChange={(e) => update({ ...row, value: e.target.value, include: !row.existing && row.include })}
      />
      <small>From {row.origin}</small>
      {row.include && !row.value.trim() && <p role="alert">Enter a value or uncheck this field.</p>}
    </div>
  )
}

//= openspec/changes/add-reviewed-autofill/specs/reviewed-autofill/spec.md#requirement-local-review
//# The side panel SHALL present editable, individually excludable proposals with their profile sources and job destination only on request.
export function Autofill({ drafts, snapshot, job, paused = false, current }: Readonly<Context>) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [review, setReview] = useState<Review>()
  const [results, setResults] = useState<Result[]>([])
  const locationScope = useRef<Scope | undefined>(undefined)
  const launch = useRef<HTMLButtonElement>(null)
  const restore = useRef(false)
  useLayoutEffect(() => {
    if (!open && restore.current && !paused) {
      restore.current = false
      launch.current?.focus()
    }
  }, [open, paused])
  const live = useRef(false)
  const pending = useRef<AbortController | undefined>(undefined)
  function cancelFill() {
    if (!pending.current) return
    pending.current.abort()
    pending.current = undefined
    setReview(undefined)
    setBusy(false)
  }
  useLayoutEffect(() => {
    if (paused) cancelFill()
  }, [paused])
  useLayoutEffect(() => {
    live.current = true
    window.addEventListener('pagehide', cancelFill)
    return () => {
      window.removeEventListener('pagehide', cancelFill)
      cancelFill()
      live.current = false
    }
  }, [snapshot])
  //= openspec/changes/unify-chrome-panel/specs/panel-session/spec.md#requirement-pending-review
  //# The panel SHALL restore an unfilled draft only after validating the original tab, document, listing, account, grant, form and deadline.
  useEffect(() => {
    const saved = drafts?.get(snapshot.tabId)
    if (!saved || !drafts) return
    let active = true
    const draft = saved.review
    setOpen(true)
    setBusy(true)
    async function restoreDraft() {
      if (saved?.key !== snapshot.key || draft.expires <= Date.now()) throw new Error(stale)
      const grant = await verify(snapshot, () => active)
      if (grant !== draft.grant || (await execute(snapshot, draft, { validate: true })) !== true)
        throw new Error(stale)
      if (active)
        setReview({
          ...draft,
          rows: draft.rows.map((row) => (row.existing ? { ...row, include: false } : row)),
        })
    }
    void restoreDraft()
      .catch(() => {
        if (active) {
          drafts.delete(snapshot.tabId)
          setError(stale)
        }
      })
      .finally(() => {
        if (active) setBusy(false)
      })
    return () => {
      active = false
    }
  }, [drafts, snapshot])
  useLayoutEffect(() => {
    if (!drafts || !review) return
    const id = snapshot.tabId
    const { token, expires } = review
    const first = drafts.get(id)?.review.token !== token
    drafts.set(id, { key: snapshot.key, review })
    if (first)
      setTimeout(
        () => {
          if (drafts.get(id)?.review.token === token) drafts.delete(id)
        },
        Math.max(0, expires - Date.now()),
      )
  }, [review, drafts, snapshot])
  const deadline = review?.expires
  useEffect(() => {
    if (!deadline) return
    const timer = setTimeout(
      () => {
        cancelFill()
        setReview(undefined)
        drafts?.delete(snapshot.tabId)
        setError(expired)
      },
      Math.max(0, deadline - Date.now()),
    )
    return () => clearTimeout(timer)
  }, [deadline, drafts, snapshot.tabId])

  async function start(file: File) {
    drafts?.delete(snapshot.tabId)
    setBusy(true)
    setError('')
    setResults([])
    locationScope.current = undefined
    try {
      const parsed = await readProfile(file)
      if (parsed.error) {
        setError(parsed.error)
        return
      }
      const { profile } = parsed
      const grant = await verify(snapshot, () => live.current)
      const draft: Review = {
        grant,
        token: crypto.randomUUID(),
        expires: Math.min(Date.now() + 120000, snapshot.expires ?? 0),
        rows: [],
        filename: file.name,
      }
      const fields = await execute(snapshot, draft)
      if (!fields) setError(unavailable)
      else if (live.current) setReview({ ...draft, rows: proposals(fields as Field[], profile) })
    } catch (e) {
      const message = e instanceof Error ? e.message : ''
      setError([sessionError, stale].includes(message) ? message : permission)
    } finally {
      setBusy(false)
    }
  }

  async function fill(draft: Review) {
    if (pending.current) return
    drafts?.delete(snapshot.tabId)
    const attempt = new AbortController()
    pending.current = attempt
    const active = () => pending.current === attempt && live.current && (current?.() ?? true)
    setBusy(true)
    try {
      const grant = await verify(snapshot, active)
      if (grant !== draft.grant || Date.now() >= draft.expires) throw new Error(stale)
      const outcomes = await applyApproved(snapshot, draft, active, attempt.signal)
      if (!outcomes || !active()) throw new Error(stale)
      locationScope.current = { grant, token: draft.token, expires: draft.expires }
      setResults(draft.rows.map((row, index) => resultFor(row, index, outcomes[index])))
    } catch {
      if (active()) setError(stale)
    } finally {
      if (pending.current === attempt) {
        pending.current = undefined
        setReview(undefined)
        setBusy(false)
      }
    }
  }
  async function show(index: number) {
    const scope = locationScope.current
    if (!scope) return
    setBusy(true)
    setError('')
    try {
      const grant = await verify(snapshot, () => live.current)
      if (grant !== scope.grant || scope.expires <= Date.now()) throw new Error(stale)
      if ((await execute(snapshot, scope, { show: index })) !== true) throw new Error(stale)
    } catch {
      setError('This form or connection changed. Review the page again to locate fields.')
    } finally {
      setBusy(false)
    }
  }
  function changeAnswer(next: Row) {
    setReview(
      (current) =>
        current && { ...current, rows: current.rows.map((row) => (row.id === next.id ? next : row)) },
    )
  }
  function close() {
    cancelFill()
    drafts?.delete(snapshot.tabId)
    restore.current = true
    locationScope.current = undefined
    setReview(undefined)
    setOpen(false)
    setResults([])
    setError('')
  }
  if (!open)
    return (
      <button ref={launch} disabled={paused} onClick={() => setOpen(true)}>
        Review autofill
      </button>
    )
  return (
    <AutofillView
      {...{ job, busy: busy || paused, error, results, review, changeAnswer, close, fill, start, show }}
    />
  )
}

type View = {
  job: Listing
  busy: boolean
  error: string
  results: Result[]
  show: (index: number) => void
  review?: Review
  changeAnswer: (row: Row) => void
  close: () => void
  fill: (draft: Review) => void
  start: (file: File) => void
}

//= openspec/changes/add-reviewed-autofill/specs/reviewed-autofill/spec.md#requirement-actionable-review
//# The panel SHALL announce grouped outcomes with errors first and support keyboard dismissal back to the review button.
function Results({ results, busy, show }: Readonly<Pick<View, 'results' | 'busy' | 'show'>>) {
  const groups = ['Needs attention', 'Do it yourself', 'Changed', 'Skipped']
    .map((group) => ({
      group,
      items: results.filter((item) => item.group === group),
    }))
    .filter((section) => section.items.length)
  return (
    <>
      <output className="summary">
        {groups.map((section) => section.group + ' ' + section.items.length).join(' · ')}
      </output>
      {groups.map(({ group, items }) => (
        <section key={group}>
          <h3>
            {group} ({items.length})
          </h3>
          <ul>
            {items.map((item) => (
              <li key={item.id}>
                <span>{item.text}</span>
                <button
                  className="locate"
                  aria-label={'Show on page · ' + item.text}
                  disabled={busy}
                  onClick={() => show(item.index)}
                >
                  Show on page
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p>Check the page for later errors. Continue or submit yourself.</p>
    </>
  )
}
export function AutofillView({
  job,
  busy,
  error,
  results,
  review,
  changeAnswer,
  close,
  fill,
  start,
  show,
}: Readonly<View>) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    title.current?.focus()
  }, [review?.token, error])
  useEffect(() => {
    if (busy && !review) return
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape') close()
    }
    document.addEventListener('keydown', dismiss)
    return () => document.removeEventListener('keydown', dismiss)
  }, [busy, close, review])
  const count = review ? approved(review.rows).length : 0
  return (
    <section className="autofill" aria-label="Autofill">
      <h2 tabIndex={-1} ref={title}>
        {results.length ? 'Autofill results' : 'Review autofill'}
      </h2>
      <b>
        {job.company} · {job.title} · {job.externalId}
      </b>
      <small>{new URL(job.link).hostname}</small>
      {error && <p role="alert">{error}</p>}
      {busy && <output>Checking this job and form…</output>}
      {results.length > 0 && <Results results={results} show={show} busy={busy} />}
      {!review && !busy && (
        <>
          {results.length ? (
            <h3>Fill again with a profile file</h3>
          ) : (
            <>
              <p>
                Choose a local profile exported from a job board, or create a JSON file using the example. It
                stays on this device. Only approved answers go to the site.
              </p>
              <p>
                Always handle accounts, EEO, disability, veteran status, work authorization, sponsorship,
                salary, attestations and files yourself.
              </p>
            </>
          )}
          <details>
            <summary>Profile JSON format</summary>
            <p>
              Copy this example into a text editor. Replace the example values and save as profile.json. Omit
              any sections you don’t need.
            </p>
            <code>
              {JSON.stringify(
                {
                  nameData: { firstName: 'Mira', lastName: 'Park' },
                  contactData: { email: 'mira@example.test' },
                  jobData: [{ company: 'Studio', jobTitle: 'Designer' }],
                  educationData: [{ school: 'College', degree: 'BS' }],
                },
                null,
                2,
              )}
            </code>
          </details>
          <label>
            <span>Profile JSON</span>
            <input
              type="file"
              accept=".json,application/json"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) start(file)
              }}
            />
          </label>
        </>
      )}
      {review && (
        <>
          <p>
            Uncheck answers to skip them. Existing answers stay unless you select Replace. The site may save
            changes immediately.
          </p>
          <output className="summary">
            {count} selected from <bdi>{review.filename}</bdi>. Review expires after two minutes.
          </output>
          {!review.rows.some((row) => !row.reason) && (
            <p role="alert">
              No matching answers. Check the file and page, then cancel and choose another profile.
            </p>
          )}
          <fieldset disabled={busy}>
            <legend>Proposed answers</legend>
            {review.rows
              .filter((row) => !row.reason)
              .map((row) => (
                <Proposal key={row.id} row={row} update={changeAnswer} />
              ))}
          </fieldset>
          {['Protected', 'Other manual fields'].map((heading) => {
            const rows = review.rows.filter(
              (row) => row.reason?.startsWith('Protected') === (heading === 'Protected'),
            )
            return (
              rows.length > 0 && (
                <section key={heading}>
                  <h3>
                    {heading} ({rows.length})
                  </h3>
                  {rows.map((row) => (
                    <Proposal key={row.id} row={row} update={changeAnswer} />
                  ))}
                </section>
              )
            )
          })}
          <p>Handle accounts, sensitive questions, attestations, files and remaining steps yourself.</p>
          <button
            disabled={busy || !count || review.rows.some((row) => row.include && !row.value.trim())}
            onClick={() => fill(review)}
          >
            Fill selected ({count})
          </button>
        </>
      )}
      <button disabled={busy && !review} className="quiet" onClick={close}>
        {results.length ? 'Close results' : 'Cancel autofill'}
      </button>
    </section>
  )
}
