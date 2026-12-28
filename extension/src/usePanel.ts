import { useEffect, useRef } from 'react'
import type { Snapshot } from './contracts.ts'

type Launch = { snapshot: Snapshot; title: string; company: string }

export function openPanel(snapshot: Snapshot, title: string, company: string) {
  // Keep open() in the button's user gesture. Chrome may dismiss the popup immediately.
  void chrome.runtime.sendMessage({ type: 'launch', snapshot, title, company })
  return chrome.sidePanel.open({ windowId: snapshot.windowId })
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
    (!b.title || b.title === a.title) &&
    (!b.company || b.company === a.company)
  )
}

//= openspec/changes/add-job-side-panel/specs/job-side-panel/spec.md#requirement-scoped-job-review
//# The panel SHALL suspend stale job actions across tab, document or account changes until the user reviews the active job.
export function usePanel(
  panel: boolean,
  snapshot: Snapshot | undefined,
  receive: (entry: Launch) => void,
  pause: (message: string, forget?: boolean) => void,
) {
  const callbacks = useRef({ receive, pause })
  callbacks.current = { receive, pause }
  useEffect(() => {
    if (!panel) return
    let live = true
    let windowId: number | undefined
    let sequence = 0
    async function claim() {
      const current = ++sequence
      const entry = await chrome.runtime.sendMessage({ type: 'claim', windowId })
      if (live && current === sequence && entry) callbacks.current.receive(entry)
    }
    function launched(message: { type: string }, sender: chrome.runtime.MessageSender): undefined {
      if (
        message?.type === 'launch' &&
        sender.id === chrome.runtime.id &&
        sender.url === chrome.runtime.getURL('popup.html') &&
        windowId !== undefined
      )
        void claim()
    }
    function changed() {
      sequence++
      callbacks.current.pause('The page changed. Review the active job before continuing.')
    }
    function activated(info: { windowId: number }) {
      if (info.windowId === windowId) changed()
    }
    function updated(id: number, change: { status?: string; url?: string }, tab: chrome.tabs.Tab) {
      if (tab.windowId === windowId && tab.active && (change.status === 'loading' || change.url)) changed()
    }
    function account(changes: Record<string, chrome.storage.StorageChange>, area: string) {
      if (area === 'session' && changes.session) {
        sequence++
        callbacks.current.pause(
          changes.session.newValue
            ? 'Connection changed. Review the job again.'
            : 'Connection ended. Review the job and reconnect OfferPlus.',
          true,
        )
      }
    }
    chrome.runtime.onMessage.addListener(launched)
    chrome.tabs.onActivated.addListener(activated)
    chrome.tabs.onUpdated.addListener(updated)
    chrome.storage.onChanged.addListener(account)
    void chrome.windows.getCurrent().then((win) => {
      windowId = win.id
      if (live) void claim()
    })
    return () => {
      live = false
      chrome.runtime.onMessage.removeListener(launched)
      chrome.tabs.onActivated.removeListener(activated)
      chrome.tabs.onUpdated.removeListener(updated)
      chrome.storage.onChanged.removeListener(account)
    }
  }, [panel])
  useEffect(() => {
    if (!panel || !snapshot?.expires) return
    const timer = setTimeout(
      () => callbacks.current.pause('Session expired. Review the current tab, then reconnect OfferPlus.', true),
      Math.max(0, snapshot.expires - Date.now()),
    )
    return () => clearTimeout(timer)
  }, [panel, snapshot])
}
