import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Listing, Snapshot } from './contracts'
import { applicationForm, type Field, type Answer } from './applicationForm'
import { approved, proposals, type Row } from './proposals'

type Review = { token: string; expires: number; grant: string; rows: Row[] }
type Context = { snapshot: Snapshot; job: Listing }
const stale = 'Form or session changed. Check the page and review again.'
const unavailable = 'No single supported application form here. Complete this step manually.'

//= openspec/changes/add-reviewed-autofill/specs/reviewed-autofill/spec.md#requirement-bound-approval
//# The extension SHALL require fresh approval after a change of active tab, document, job, form, reviewed answer, grant or account.
async function verify(snapshot: Snapshot, live: () => boolean) {
  if (!live()) throw new Error(stale)
  const reply = await chrome.runtime.sendMessage({ type: 'panelGrant', connection: snapshot.connection })
  const grant = reply?.value?.grantId
  if (!live() || typeof grant !== 'string' || !grant) throw new Error(stale)
  const current = await chrome.runtime.sendMessage({ type: 'capture' })
  if (!live() || current?.value?.key !== snapshot.key) throw new Error(stale)
  return grant
}

async function execute(snapshot: Snapshot, review: Review, answers?: Answer[]) {
  const { token, expires } = review
  const [injection] = await chrome.scripting.executeScript({
    target: { tabId: snapshot.tabId, documentIds: [snapshot.documentId] },
    func: applicationForm,
    args: [{ token, expires, listing: snapshot.listing, ...(answers ? { answers } : {}) }],
  })
  if (injection?.frameId !== 0 || injection.documentId !== snapshot.documentId) return null
  return injection.result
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
      <input
        aria-label={row.label}
        autoComplete="off"
        spellCheck={false}
        maxLength={300}
        value={row.value}
        onChange={(e) => update({ ...row, value: e.target.value })}
      />
      <small>Profile · {row.origin}</small>
      {row.include && !row.value.trim() && <p role="alert">Enter a value or uncheck this field.</p>}
    </div>
  )
}

//= openspec/changes/add-reviewed-autofill/specs/reviewed-autofill/spec.md#requirement-local-review
//# The side panel SHALL present editable, individually excludable proposals with their profile sources and job destination only on request.
export function Autofill({ snapshot, job }: Readonly<Context>) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [review, setReview] = useState<Review>()
  const [results, setResults] = useState<{ id: string; text: string }[]>([])
  const live = useRef(false)
  const title = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    live.current = true
    return () => {
      live.current = false
    }
  }, [snapshot])
  useEffect(() => {
    if (open) title.current?.focus()
  }, [open, review?.token, error])
  const deadline = review?.expires
  useEffect(() => {
    if (!deadline) return
    const timer = setTimeout(
      () => {
        setReview(undefined)
        setError(stale)
      },
      Math.max(0, deadline - Date.now()),
    )
    return () => clearTimeout(timer)
  }, [deadline])

  async function start(file: File) {
    setBusy(true)
    setError('')
    setResults([])
    try {
      if (file.size > 10_000_000) throw new Error()
      const profile = JSON.parse(await file.text())
      if (!profile || typeof profile !== 'object' || Array.isArray(profile)) throw new Error()
      const grant = await verify(snapshot, () => live.current)
      const draft: Review = {
        grant,
        token: crypto.randomUUID(),
        expires: Math.min(Date.now() + 120000, snapshot.expires ?? 0),
        rows: [],
      }
      const fields = await execute(snapshot, draft)
      if (!fields) setError(unavailable)
      else if (live.current) setReview({ ...draft, rows: proposals(fields as Field[], profile) })
    } catch (e) {
      setError(
        e instanceof Error && e.message === stale
          ? stale
          : 'Check your profile JSON and page access. Choose a file up to 10 MB.',
      )
    } finally {
      setBusy(false)
    }
  }

  async function fill(draft: Review) {
    setBusy(true)
    try {
      const grant = await verify(snapshot, () => live.current)
      if (grant !== draft.grant || Date.now() >= draft.expires) throw new Error(stale)
      const outcomes = await execute(snapshot, draft, approved(draft.rows))
      if (!outcomes) throw new Error(stale)
      setResults(draft.rows.map((row, index) => ({ id: row.id, text: row.label + ' · ' + outcomes[index] })))
    } catch {
      setError(stale)
    } finally {
      setReview(undefined)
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
    setReview(undefined)
    setOpen(false)
    setResults([])
    setError('')
  }
  if (!open) return <button onClick={() => setOpen(true)}>Review autofill</button>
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
      {results.length > 0 && (
        <>
          <ul>
            {results.map(({ id, text }) => (
              <li key={id}>{text}</li>
            ))}
          </ul>
          <p>Check the page for later errors. Continue or submit yourself.</p>
        </>
      )}
      {!review && !busy && (
        <>
          <p>
            Choose a local profile JSON for this step. It stays on this device. Only values you approve go to
            this site.
          </p>
          <label>
            Profile JSON
            <input
              type="file"
              accept=".json,application/json"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void start(file)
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
          <fieldset disabled={busy}>
            <legend>Proposed answers</legend>
            {review.rows.map((row) => (
              <Proposal key={row.id} row={row} update={changeAnswer} />
            ))}
          </fieldset>
          <p>Handle accounts, sensitive questions, attestations, files and remaining steps yourself.</p>
          <button
            disabled={busy || !count || review.rows.some((row) => row.include && !row.value.trim())}
            onClick={() => void fill(review)}
          >
            Fill selected ({count})
          </button>
        </>
      )}
      <button disabled={busy} className="quiet" onClick={close}>
        {results.length ? 'Close results' : 'Cancel autofill'}
      </button>
    </section>
  )
}
