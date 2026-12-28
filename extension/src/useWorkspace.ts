import { useEffect, useRef, useState } from 'react'
import { fields, web, type Checks, type Listing, type Snapshot } from './contracts.ts'
import { samePosting } from './usePanel'
import { readSummary, type PanelSummary, type WorkspaceAction } from '../../frontend/src/services/panelSummary.ts'

type Pair = {
  snapshot: Snapshot
  job: Listing
  tab: number
  url: string
  port?: chrome.runtime.Port
  request?: string
  viewing?: string
  grant?: string
}
type Reply = { type: string; request: string; summary?: unknown }
const retry = 'Could not verify the job or session. Review the listing and reconnect if needed.'

function matches(pair: Pair, checks: Checks) {
  const args = new URL(pair.url).searchParams
  const h = checks.history
  return (
    !h.state &&
    (h.application_id
      ? args.get('applicationId') === String(h.application_id)
      : Boolean(h.saved_id && args.get('savedJobId') === h.saved_id))
  )
}

async function validate(pair: Pair) {
  const { snapshot, job } = pair
  const result = await chrome.runtime.sendMessage({ type: 'check', key: snapshot.key, job: fields(job) })
  if (!result?.value || !matches(pair, result.value)) throw new Error(retry)
  return result.value as Checks
}

//= openspec/changes/add-job-side-panel/specs/job-side-panel/spec.md#requirement-consented-workspace-return
//# The panel SHALL accept a summary only from the paired ResumeGPT tab after explicit consent and a fresh grant, owner and opportunity check.
export function useWorkspace(
  panel: boolean,
  snapshot: Snapshot | undefined,
  job: Listing | undefined,
  onReturn: (pair: Pair, checks: Checks) => void,
  onError: (message: string) => void,
) {
  const current = useRef<Pair | undefined>(undefined)
  const callbacks = useRef({ onReturn, onError })
  callbacks.current = { onReturn, onError }
  const [summary, setSummary] = useState<PanelSummary>()
  const [sharedLabel, setSharedLabel] = useState<string>()
  const [paired, setPaired] = useState(false)
  const [inWorkspace, setInWorkspace] = useState(false)
  function clear() {
    const old = current.current
    current.current = undefined
    old?.port?.disconnect()
    setSummary(undefined)
    setSharedLabel(undefined)
    setPaired(false)
    setInWorkspace(false)
  }
  useEffect(() => {
    if (!panel) return
    function activated(info: { windowId: number; tabId: number }) {
      const pair = current.current
      if (info.windowId !== pair?.snapshot.windowId) return
      setInWorkspace(pair.tab === info.tabId)
      setSummary(undefined)
      setSharedLabel(pair.tab === info.tabId ? pair.viewing : undefined)
      pair.viewing = undefined
      if (info.tabId !== pair.snapshot.tabId || !pair.grant) pair.request = undefined
    }
    function updated(tab: number, change: { status?: string; url?: string }) {
      const pair = current.current
      if (pair?.snapshot.tabId !== tab || (!change.url && change.status !== 'loading')) return
      pair.request = undefined
      setSummary(undefined)
      setSharedLabel(undefined)
    }
    function removed(id: number) {
      const pair = current.current
      if (pair && (pair.tab === id || pair.snapshot.tabId === id)) clear()
    }
    function connect(port: chrome.runtime.Port) {
      const pair = current.current
      const sender = port.sender
      if (
        !pair ||
        port.name !== 'resume-panel' ||
        sender?.tab?.id !== pair.tab ||
        sender.frameId !== 0 ||
        sender.origin !== web ||
        sender.url !== pair.url
      )
        return
      pair.port?.disconnect()
      pair.port = port
      setPaired(true)
      const invalidate = () => {
        pair.request = undefined
        pair.grant = undefined
        pair.viewing = undefined
        setSummary(undefined)
        setSharedLabel(undefined)
      }
      invalidate()
      const bound = () => current.current === pair && pair.port === port
      port.onDisconnect.addListener(() => {
        if (!bound()) return
        invalidate()
        pair.port = undefined
        setPaired(false)
        setInWorkspace(false)
      })
      const verify = async (request: string, valid: () => boolean) => {
        invalidate()
        pair.request = request
        const result = await chrome.runtime.sendMessage({
          type: 'panelGrant',
          connection: pair.snapshot.connection,
        })
        if (!valid()) return
        if (!result?.value?.grantId || !(await chrome.tabs.get(pair.tab)).active) throw new Error(retry)
        if (!valid()) return
        pair.grant = result.value.grantId
        port.postMessage({ type: 'verify', request, grantId: pair.grant })
      }
      const returnToListing = async (request: string, valid: () => boolean) => {
        if (!(await chrome.tabs.get(pair.tab)).active || !valid()) throw new Error(retry)
        await chrome.tabs.update(pair.snapshot.tabId, { active: true })
        if (!valid()) return
        await validate(pair)
        if (valid()) port.postMessage({ type: 'read', request, grantId: pair.grant })
      }
      const handle = async ({ type, request, summary }: Reply) => {
        if (!bound()) return
        if (type === 'invalidate') return invalidate()
        if (!request || typeof request !== 'string') return
        const valid = () => bound() && request === pair.request
        if (type === 'request') return verify(request, valid)
        if (!valid() || !pair.grant) return
        if (type === 'ready') return returnToListing(request, valid)
        if (type === 'summary') {
          const value = readSummary(summary)
          if (!value) throw new Error(retry)
          const checks = await validate(pair)
          if (!valid()) return
          invalidate()
          callbacks.current.onReturn(pair, checks)
          setSummary(value)
        }
      }
      port.onMessage.addListener((msg: Reply) => {
        void handle(msg).catch(() => {
          if (!bound() || pair.request !== msg.request) return
          invalidate()
          port.postMessage({ type: 'error', request: msg.request })
          callbacks.current.onError(retry)
        })
      })
      port.postMessage({ type: 'paired' })
    }
    chrome.runtime.onConnectExternal.addListener(connect)
    chrome.tabs.onActivated.addListener(activated)
    chrome.tabs.onRemoved.addListener(removed)
    chrome.tabs.onUpdated.addListener(updated)
    return () => {
      chrome.runtime.onConnectExternal.removeListener(connect)
      chrome.tabs.onActivated.removeListener(activated)
      chrome.tabs.onRemoved.removeListener(removed)
      chrome.tabs.onUpdated.removeListener(updated)
      clear()
    }
  }, [panel])
  async function open(params: URLSearchParams) {
    if (!snapshot || !job) return
    clear()
    params.set('panel', chrome.runtime.id)
    const url = web + '/resumegpt?' + params
    const tab = await chrome.tabs.create({ active: false, windowId: snapshot.windowId })
    if (!tab.id) throw new Error(retry)
    if (!(await chrome.tabs.get(snapshot.tabId)).active) throw new Error(retry)
    current.current = { snapshot, job, tab: tab.id, url }
    await chrome.tabs.update(tab.id, { active: true, url })
  }
  const pair = current.current
  const available =
    paired &&
    pair &&
    snapshot &&
    job &&
    (pair.snapshot.key === snapshot.key || samePosting(pair.snapshot, snapshot)) &&
    pair.job.company === job.company &&
    pair.job.title === job.title
  async function focus(action: WorkspaceAction) {
    if (!available || !pair.port || pair !== current.current) throw new Error(retry)
    pair.snapshot = snapshot
    await validate(pair)
    if (pair !== current.current || !pair.port) throw new Error(retry)
    pair.viewing = summary?.label
    await chrome.tabs.update(pair.tab, { active: true })
    pair.port.postMessage({
      type: 'focus',
      action,
      eventId: action === 'original' ? summary?.confirmed : undefined,
    })
  }
  function review(next: Snapshot, listing: Listing) {
    const existing = current.current
    if (!existing) return
    if (
      (existing.snapshot.key !== next.key && !samePosting(existing.snapshot, next)) ||
      existing.job.title !== listing.title ||
      existing.job.company !== listing.company
    )
      clear()
    else existing.snapshot = next
  }
  async function back() {
    if (!pair || !(await chrome.tabs.get(pair.tab)).active || pair !== current.current) throw new Error(retry)
    pair.request = undefined
    await chrome.tabs.update(pair.snapshot.tabId, { active: true })
    try {
      const checks = await validate(pair)
      if (pair === current.current) callbacks.current.onReturn(pair, checks)
    } catch {
      if (pair === current.current) callbacks.current.onError(retry)
    }
  }
  return {
    clear,
    review,
    open,
    available,
    summary,
    inWorkspace,
    focus,
    sharedLabel,
    context: pair?.job,
    expiry: pair?.snapshot,
    back,
    invalidate: () => setSummary(undefined),
  }
}
