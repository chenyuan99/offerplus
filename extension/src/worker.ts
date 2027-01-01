import { applicationForm } from './applicationForm.ts'
import { apiOrigin, fields, validMessage, web, type Checks, type Job, type Message, type Snapshot } from './contracts.ts'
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
    method: body === undefined ? 'GET' : 'POST',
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
  await chrome.storage.local.remove('reconnect')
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

const restricted = 'OfferPlus can’t read this page. Open a job listing to review it.'
const access = 'Click the OfferPlus icon in the toolbar to read this page.'
async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (tab?.id === undefined || tab.status === 'loading') throw new Error(restricted)
  if (tab.url && /^(?:chrome:|chrome-extension:|https:\/\/chromewebstore\.google\.com\/)/i.test(tab.url))
    throw new Error(restricted)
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
  if (!listing) throw new Error(restricted)
  const session = await current()
  const expires = session ? Date.parse(session.expires_at) : undefined
  const connected = expires !== undefined && expires > Date.now()
  if (session && !connected) await forget(session.access)
  const connection = connected ? session?.identity : undefined
  const documentId = injection.documentId
  const knownApplyPlatform = ['Lever', 'Greenhouse', 'Workday'].includes(listing.platform)
  let form = false
  let applyPage = false
  if (listing.externalId && knownApplyPlatform && !listing.waiting) {
    const [probe] = await chrome.scripting.executeScript({
      target: { tabId, documentIds: [documentId] },
      func: applicationForm,
      args: [{ token: '', expires: Date.now() + 5000, listing, probe: true }],
    })
    form = probe?.result === true
  }
  if (!form && knownApplyPlatform) {
    const [step] = await chrome.scripting.executeScript({
      target: { tabId, documentIds: [documentId] },
      func: () => /\/(?:apply|application|applications)(?:\/|$)/i.test(location.pathname),
    })
    applyPage = step?.result === true
  }
  if ((await activeTab()).tabId !== tabId) throw new Error('Active tab changed. Review the job again.')
  const key = scope + JSON.stringify([documentId, listing, connection, connected ? expires : null])
  return {
    listing,
    form,
    applyPage,
    key,
    connected,
    tabId,
    windowId,
    documentId,
    connection,
    expires: connected ? expires : undefined,
  }
}
async function verify(key: string, link: string, access: string) {
  const snapshot = await capture(key)
  if (snapshot.listing.waiting || key !== snapshot.key || link !== snapshot.listing.link)
    throw new Error('Listing changed. Review the active tab again.')
  if (!snapshot.connected) throw new Error('Session expired. Reconnect OfferPlus.')
  if (access !== (await current())?.access) throw new Error('Account changed. Review again.')
  return snapshot
}

//= openspec/changes/unify-chrome-panel/specs/panel-session/spec.md#requirement-coherent-posting
//# The extension SHALL reject partial listing transitions and verify the current account bookmark against the reviewed posting before reporting a history match or recording an application.
// The API indexes by URL. Resolve the actual account row in this worker only.
// Capture binds any requisition to that destination before producing the key.
async function bookmark(snapshot: Snapshot, job: Job, access: string, id: unknown, correcting = false) {
  const conflict = new Error('Bookmark mismatch. Check Saved jobs and reload the original listing.')
  if (typeof id !== 'string' || !id.trim()) throw conflict
  await verify(snapshot.key, job.link, access)
  const rows = await request('/saved-jobs', undefined, access)
  await verify(snapshot.key, job.link, access)
  if (!Array.isArray(rows)) throw conflict
  const matches = rows.filter((row) => row?.id === id || row?.job_url === job.link)
  const row = matches[0]
  if (matches.length !== 1 || row.id !== id || row.job_url !== job.link) throw conflict
  if (row.job_title === job.title && row.company_name === job.company) return { id }
  // An explicit edit can update the exact original, never an unrelated row.
  const original = snapshot.listing
  if (correcting && original.title && original.company &&
      row.job_title === original.title && row.company_name === original.company) return undefined
  throw conflict
}

async function checkPosting(snapshot: Snapshot, job: Job, access: string, saving: boolean) {
  const result: Checks = await request('/jobs/check', job, access)
  await verify(snapshot.key, job.link, access)
  const history = result?.history
  if (!history || (history.state && history.saved_id != null))
    throw new Error('Bookmark mismatch. Reload the original listing.')
  if (history.saved_id != null) {
    const match = await bookmark(snapshot, job, access, history.saved_id, saving)
    if (!saving) return result
    if (match) return match
  } else {
    if (!saving) return result
    if (history.state || history.saved_id !== null)
      throw new Error('Save unconfirmed. Check Saved jobs before retrying.')
  }
  await verify(snapshot.key, job.link, access)
  return request('/saved-jobs', job, access)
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
  const snapshot = await verify(msg.key, msg.job.link, session.access)
  const job = fields(msg.job)
  if (msg.type === 'review') {
    const [capture] = await chrome.scripting.executeScript({
      target: { tabId: snapshot.tabId, documentIds: [snapshot.documentId] },
      files: ['capture.js', 'review.js'],
    })
    await verify(msg.key, job.link, session.access)
    return capture.result ?? ''
  }
  if (msg.type === 'tailor') {
    if (msg.expected?.saved_id) await bookmark(snapshot, job, session.access, msg.expected.saved_id)
    const endpoint = '/saved-jobs/tailor-reviewed'
    const target = await request(
      endpoint,
      { ...job, reviewed: msg.reviewed, confirmed: true, expected: msg.expected },
      session.access,
    )
    await verify(msg.key, job.link, session.access)
    return target
  }
  if (msg.type === 'record') {
    await bookmark(snapshot, job, session.access, msg.id)
    const result = await request(
      '/saved-jobs/' + msg.id + '/apply',
      { confirmed: msg.confirmed, submitted: msg.submitted },
      session.access,
    )
    await verify(msg.key, job.link, session.access)
    return result
  }
  const result = await checkPosting(snapshot, job, session.access, msg.type === 'save')
  await verify(msg.key, job.link, session.access)
  return result
}

//= openspec/changes/add-chrome-extension/specs/chrome-extension/spec.md#requirement-user-initiated-capture
//# The extension SHALL read the active listing only on user invocation and accept record changes only from trusted extension UI.
export function startWorker() {
  //= openspec/changes/unify-chrome-panel/specs/panel-session/spec.md#requirement-toolbar-access
  //# The toolbar action SHALL open or refresh the side panel for the clicked tab without additional site permissions.
  chrome.action.onClicked.addListener(({ id, windowId }) => {
    if (id === undefined) return
    void chrome.sidePanel.open({ tabId: id }).catch(() => undefined)
    // Cold panels capture on mount. Already-open panels need a new read.
    void chrome.runtime.sendMessage({ type: 'toolbar', windowId, tabId: id }).catch(() => undefined)
  })
  //= openspec/changes/unify-chrome-panel/specs/panel-session/spec.md#requirement-upgrade-recovery
  //# The panel SHALL prompt previous installations to reconnect and retain the verified section after connecting.
  chrome.runtime.onInstalled.addListener(({ reason, previousVersion }) => {
    if (reason === 'update' && previousVersion === '0.1.0') void chrome.storage.local.set({ reconnect: true })
  })
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (
      sender.id !== chrome.runtime.id ||
      sender.url !== chrome.runtime.getURL('sidepanel.html') ||
      (sender.frameId ?? 0) !== 0
    )
      return false
    if (!validMessage(msg) || (msg.type === 'tailor' && !msg.expected)) return false
    run(msg)
      .then((value) => reply({ value }))
      .catch(async (error) => {
        let message = error.message
        if (error instanceof TypeError || error?.name === 'TimeoutError')
          message = 'Connection lost. Result unconfirmed. Retry safely.'
        else if (message.includes('Cannot access') || message.includes('permission'))
          message = /chrome:|web store|extensions gallery|chrome-extension:/i.test(message)
            ? restricted
            : access
        reply({ error: message, disconnected: !(await current()) })
      })
    return true
  })
}
