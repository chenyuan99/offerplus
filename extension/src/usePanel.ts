import { useCallback, useEffect, useRef } from 'react'
import { probeForm } from './applicationForm.ts'
import type { Listing, Snapshot } from './contracts.ts'

declare function offerPlusCapture(review: boolean): Listing | null

// Runs only in the already granted document while this panel is mounted.
// Compare locally so no background forms, answers or descriptions are returned.
export function postingChanged(before?: Listing) {
  if (!before || document.visibilityState !== 'visible') return false
  const now = offerPlusCapture(false)
  return (
    !now ||
    now.formRequisition !== before.formRequisition ||
    Object.keys(before).some((field) => now[field as keyof Listing] !== before[field as keyof Listing])
  )
}
export function useListingChanges(snapshot: Snapshot | undefined, changed: (id: number) => void) {
  const notify = useRef(changed)
  notify.current = changed
  useEffect(() => {
    if (!snapshot?.documentId) return
    let live = true
    let timer: ReturnType<typeof setTimeout>
    const { tabId, documentId, listing, formId, applyPage } = snapshot
    async function probe() {
      const [result] = await chrome.scripting
        .executeScript({
          target: { tabId, documentIds: [documentId] },
          func: postingChanged,
          args: [listing],
        })
        .catch(() => [])
      if (!live) return
      let changed = result?.result !== false
      if (!changed && (formId || (listing.platform === 'Workday' && applyPage))) {
        const current = await probeForm(tabId, documentId, listing).catch(() => null)
        if (!live) return
        changed = !current || current.formId !== formId
      }
      if (changed) notify.current(tabId)
      else timer = setTimeout(probe, 350)
    }
    timer = setTimeout(probe, 350)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [snapshot])
}

export function samePosting(previous: Snapshot, next: Snapshot) {
  const a = previous.listing
  const b = next.listing
  return (
    previous.tabId === next.tabId &&
    previous.windowId === next.windowId &&
    previous.connection === next.connection &&
    a.link === b.link &&
    a.platform === b.platform &&
    Boolean(a.externalId) &&
    a.externalId === b.externalId &&
    (b.title === a.title || (!b.title && previous.documentId !== next.documentId)) &&
    (b.company === a.company || (!b.company && previous.documentId !== next.documentId))
  )
}

export function canOfferPrior(prior: Listing, waiting: Listing) {
  return Boolean(
    prior.title.trim() && prior.company.trim() && prior.externalId &&
    prior.platform === 'Workday' && waiting.platform === prior.platform &&
    prior.link === waiting.link &&
    (!waiting.title || waiting.title.toLowerCase() === prior.title.toLowerCase()) &&
    (!waiting.company || waiting.company.toLowerCase() === prior.company.toLowerCase()) &&
    prior.externalId === waiting.formRequisition &&
    (!waiting.externalId || waiting.externalId === prior.externalId),
  )
}

//= openspec/changes/add-job-side-panel/specs/job-side-panel/spec.md#requirement-scoped-job-review
//# The panel SHALL suspend stale job actions across tab, document or account changes until the user reviews the active job.
export function usePanel(
  expires: number | undefined,
  refresh: (
    kind: 'tab' | 'loading' | 'page' | 'account' | 'toolbar' | 'expired' | 'navigation',
    id?: number,
  ) => void,
  discard: (id: number) => void,
) {
  const callbacks = useRef({ refresh, discard })
  callbacks.current = { refresh, discard }
  useEffect(() => {
    let live = true
    let windowId: number | undefined
    function launched(
      message: { type: string; windowId: number; tabId: number },
      sender: chrome.runtime.MessageSender,
    ): undefined {
      if (message?.type === 'toolbar' && sender.id === chrome.runtime.id && message.windowId === windowId)
        callbacks.current.refresh('toolbar', message.tabId)
    }
    function activated(info: { windowId: number; tabId: number }) {
      if (info.windowId === windowId) callbacks.current.refresh('tab', info.tabId)
    }
    function removed(id: number) {
      callbacks.current.discard(id)
    }
    function updated(id: number, change: { status?: string; url?: string }, tab: chrome.tabs.Tab) {
      if (tab.windowId !== windowId) return
      if (change.status === 'loading' || change.url) removed(id)
      if (!tab.active || (!change.status && !change.url)) return
      if (tab.status === 'loading' || change.status === 'loading') callbacks.current.refresh('loading', id)
      else callbacks.current.refresh('navigation', id)
    }
    function account(changes: Record<string, chrome.storage.StorageChange>, area: string) {
      if (area !== 'session' || !changes.session) return
      const { oldValue, newValue } = changes.session
      const expired = !newValue && Date.parse(oldValue?.expires_at) <= Date.now()
      callbacks.current.refresh(expired ? 'expired' : 'account')
    }
    chrome.runtime.onMessage.addListener(launched)
    chrome.tabs.onActivated.addListener(activated)
    chrome.tabs.onUpdated.addListener(updated)
    chrome.tabs.onRemoved.addListener(removed)
    chrome.storage.onChanged.addListener(account)
    void chrome.windows.getCurrent().then((win) => {
      windowId = win.id
      if (live) callbacks.current.refresh('tab')
    })
    return () => {
      live = false
      chrome.runtime.onMessage.removeListener(launched)
      chrome.tabs.onActivated.removeListener(activated)
      chrome.tabs.onUpdated.removeListener(updated)
      chrome.tabs.onRemoved.removeListener(removed)
      chrome.storage.onChanged.removeListener(account)
    }
  }, [])
  const expireIfNeeded = useCallback(() => {
    if (!expires || Date.now() < expires) return false
    callbacks.current.refresh('expired')
    return true
  }, [expires])
  useEffect(() => {
    if (!expires) return
    // Elapsed timers can wake before the wall-clock deadline or after a suspended tab resumes.
    let timer: ReturnType<typeof setTimeout>
    const check = () => {
      if (!expireIfNeeded()) timer = setTimeout(check, expires - Date.now())
    }
    check()
    window.addEventListener('pageshow', expireIfNeeded)
    document.addEventListener('visibilitychange', expireIfNeeded)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('pageshow', expireIfNeeded)
      document.removeEventListener('visibilitychange', expireIfNeeded)
    }
  }, [expires, expireIfNeeded])
  return expireIfNeeded
}
