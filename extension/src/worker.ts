import { apiOrigin, fields, validMessage, web, type Message, type Snapshot } from './contracts.ts'
type Session = { identity?: string; access: string; expires_at: string }
const random = () => crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '')
const store = () => chrome.storage.session
const current = async () => (await store().get('session')).session as Session | undefined
async function forget(access: string) {
  if ((await current())?.access === access) await store().remove('session')
}
function requireApi() {
  const origin = apiOrigin()
  if (!origin) throw new Error('Offline preview. Install the connected build to sign in.')
  return origin
}
async function request(path: string, body: unknown, access?: string) {
  const origin = requireApi()
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (access) headers.Authorization = 'Bearer ' + access
  const response = await fetch(origin + '/functions/v1/agent-api' + path, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    redirect: 'error',
    credentials: 'omit',
    signal: AbortSignal.timeout(15000),
  })
  if (access && (await current())?.access !== access) throw new Error('Account changed. Reopen OfferPlus.')
  if (response.status === 401 && access) await forget(access)
  if (response.status === 409 && path === '/saved-jobs/tailor-reviewed')
    throw new Error('Job changed or multiple applications match. Check the job again in OfferPlus.')
  if (!response.ok)
    throw new Error(
      response.status === 401
        ? 'Session expired. Reconnect OfferPlus.'
        : 'Request not confirmed. Review the listing and retry.',
    )
  return response.json()
}
export function validateCallback(result: string, redirect: string, state: string) {
  const url = new URL(result)
  const code = url.searchParams.get('code')
  if (url.origin + url.pathname !== redirect || url.searchParams.get('state') !== state || !code)
    throw new Error('Connection cancelled.')
  return code
}
async function connect() {
  requireApi()
  const verifier = random(),
    state = random()
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  const challenge = btoa(String.fromCodePoint(...new Uint8Array(digest)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
  const redirect_uri = chrome.identity.getRedirectURL('offerplus')
  const params = new URLSearchParams({ state, challenge, redirect_uri })
  const result = await chrome.identity.launchWebAuthFlow({
    url: web + '/extension/connect?' + params,
    interactive: true,
  })
  if (!result) throw new Error('Connection cancelled.')
  const code = validateCallback(result, redirect_uri, state)
  const session = await request('/auth/extension/exchange', { code, verifier, redirect_uri })
  const expires = Date.parse(session?.expires_at)
  if (!/^ext_[a-f0-9]{64}$/.test(session?.access) || !Number.isFinite(expires) || expires <= Date.now())
    throw new Error('OfferPlus did not return a valid session. Try connecting again.')
  await store().set({
    session: { identity: crypto.randomUUID(), access: session.access, expires_at: session.expires_at },
  })
}

async function panelGrant(session: Session, connection: string) {
  const expires = Date.parse(session.expires_at)
  if (connection !== session.identity || !Number.isFinite(expires) || expires <= Date.now())
    throw new Error('Account changed. Reconnect OfferPlus.')
  return request('/auth/extension/panel', {}, session.access)
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (tab?.id === undefined) throw new Error('Open an HTTPS job listing.')
  return { tabId: tab.id, windowId: tab.windowId }
}
async function capture(expectedKey?: string): Promise<Snapshot> {
  const { tabId, windowId } = await activeTab()
  const scope = windowId + '/' + tabId + '/'
  if (expectedKey !== undefined && !expectedKey.startsWith(scope))
    throw new Error('Active tab changed. Review the job again.')
  const [injection] = await chrome.scripting.executeScript({
    target: { tabId },
    files: ['capture.js', 'preview.js'],
  })
  const listing = injection?.result
  if (!listing) throw new Error('Open an HTTPS job listing.')
  const session = await current()
  const expires = session ? Date.parse(session.expires_at) : undefined
  const connected = expires !== undefined && expires > Date.now()
  if (session && !connected) await forget(session.access)
  if ((await activeTab()).tabId !== tabId) throw new Error('Active tab changed. Review the job again.')
  const connection = connected ? session?.identity : undefined
  const documentId = injection.documentId
  const key = scope + JSON.stringify([documentId, listing, connection, connected ? expires : null])
  return {
    listing,
    key,
    connected,
    tabId,
    windowId,
    documentId,
    connection,
    expires: connected ? expires : undefined,
  }
}
async function verify(key: string, link: string) {
  const snapshot = await capture(key)
  if (key !== snapshot.key || link !== snapshot.listing.link)
    throw new Error('Listing changed. Review the active tab again.')
  if (!snapshot.connected) throw new Error('Session expired. Reconnect OfferPlus.')
  return snapshot
}

//= openspec/changes/add-chrome-extension/specs/chrome-extension/spec.md#requirement-data-minimization-and-recovery
//# The extension SHALL restrict outbound data to required fields and show success only after server confirmation.
async function run(msg: Message) {
  if (msg.type === 'capture') return capture()
  if (msg.type === 'connect') return connect()
  const session = await current()
  if (!session) throw new Error('Connect OfferPlus first.')
  if (msg.type === 'panelGrant') return panelGrant(session, msg.connection)
  if (msg.type === 'disconnect') {
    try {
      await request('/auth/extension/revoke', {}, session.access)
    } finally {
      await forget(session.access)
    }
    return
  }
  if (!('job' in msg)) throw new Error('Unknown action')
  const snapshot = await verify(msg.key, msg.job.link)
  if (session.access !== (await current())?.access) throw new Error('Account changed. Review again.')
  const job = fields(msg.job)
  if (msg.type === 'review') {
    const [capture] = await chrome.scripting.executeScript({
      target: { tabId: snapshot.tabId, documentIds: [snapshot.documentId] },
      files: ['capture.js', 'review.js'],
    })
    await verify(msg.key, job.link)
    return capture.result ?? ''
  }
  if (msg.type === 'tailor') {
    const endpoint = msg.expected ? '/saved-jobs/tailor-reviewed' : '/saved-jobs/tailor'
    const target = await request(
      endpoint,
      { ...job, reviewed: msg.reviewed, confirmed: true, expected: msg.expected },
      session.access,
    )
    await verify(msg.key, job.link)
    return target
  }
  if (msg.type === 'record') {
    // Confirmation covers the current reviewed fields, even for a previously saved job.
    const bookmark = await request('/saved-jobs', job, session.access)
    if (bookmark.id !== msg.id) throw new Error('Saved listing changed. Check the job again.')
    await verify(msg.key, job.link)
    const result = await request(
      '/saved-jobs/' + msg.id + '/apply',
      { confirmed: msg.confirmed, submitted: msg.submitted },
      session.access,
    )
    await verify(msg.key, job.link)
    return result
  }
  const result = await request(msg.type === 'check' ? '/jobs/check' : '/saved-jobs', job, session.access)
  await verify(msg.key, job.link)
  return result
}

//= openspec/changes/add-chrome-extension/specs/chrome-extension/spec.md#requirement-user-initiated-capture
//# The extension SHALL read the active listing only on user invocation and accept record changes only from trusted extension UI.
export function startWorker() {
  // A one-shot handoff is only for a cold panel. Never cache a description or account response.
  const launches = new Map<number, { snapshot: Snapshot; title: string; company: string; until: number }>()
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    const popup = sender.url === chrome.runtime.getURL('popup.html')
    const panel = sender.url === chrome.runtime.getURL('sidepanel.html')
    if (sender.id !== chrome.runtime.id || !(popup || panel) || (sender.frameId ?? 0) !== 0) return false
    if (popup && msg?.type === 'launch') {
      const { snapshot, title, company } = msg
      if (!Number.isInteger(snapshot?.windowId) || !Number.isInteger(snapshot?.tabId)) return false
      const entry = { snapshot, title, company, until: Date.now() + 5000 }
      launches.set(snapshot.windowId, entry)
      setTimeout(() => {
        if (launches.get(snapshot.windowId) === entry) launches.delete(snapshot.windowId)
      }, 5000)
      reply(true)
      return false
    }
    if (panel && msg?.type === 'claim') {
      const entry = launches.get(msg.windowId)
      launches.delete(msg.windowId)
      if (!entry || entry.until < Date.now()) {
        reply(null)
        return false
      }
      Promise.all([activeTab(), current()])
        .then(([tab, session]) => {
          const { snapshot } = entry
          const active = session && Date.parse(session.expires_at) > Date.now() ? session : undefined
          reply(
            tab.windowId === snapshot.windowId &&
              tab.tabId === snapshot.tabId &&
              active?.identity === snapshot.connection &&
              Boolean(active) === snapshot.connected
              ? entry
              : null,
          )
        })
        .catch(() => reply(null))
      return true
    }
    if (popup && msg?.type === 'panelGrant') return false
    if (!validMessage(msg) || (panel && msg.type === 'tailor' && !msg.expected)) return false
    run(msg)
      .then((value) => reply({ value }))
      .catch(async (error) => {
        let message = error.message
        if (error instanceof TypeError || error?.name === 'TimeoutError')
          message = 'Connection lost. Result unconfirmed. Retry safely.'
        else if (message.includes('Cannot access'))
          message = 'Open the toolbar popup on this listing to allow access.'
        reply({ error: message, disconnected: !(await current()) })
      })
    return true
  })
}
