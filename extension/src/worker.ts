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
  await store().set({ session: { identity: crypto.randomUUID(), access: session.access, expires_at: session.expires_at } })
}

async function capture(): Promise<Snapshot> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (tab?.id === undefined) throw new Error('Open an HTTPS job listing.')
  const [injection] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ['capture.js'],
  })
  const listing = injection?.result
  if (!listing) throw new Error('Open an HTTPS job listing.')
  const session = await current()
  const connected = Boolean(session && Date.parse(session.expires_at) > Date.now())
  if (session && !connected) await forget(session.access)
  const key = JSON.stringify([tab.id, injection.documentId, listing, connected ? [session?.identity,session?.expires_at] : null])
  return { listing, key, connected }
}
async function verify(key: string, link: string) {
  const snapshot = await capture()
  if (!snapshot.connected || key !== snapshot.key || link !== snapshot.listing.link)
    throw new Error('Listing or account changed. Reopen OfferPlus.')
}

//= openspec/changes/add-chrome-extension/specs/chrome-extension/spec.md#requirement-data-minimization-and-recovery
//# The extension SHALL restrict outbound data to required fields and show success only after server confirmation.
async function run(msg: Message) {
  if (msg.type === 'capture') return capture()
  if (msg.type === 'connect') return connect()
  const session = await current()
  if (!session) throw new Error('Connect OfferPlus first.')
  if (msg.type === 'disconnect') {
    try {
      await request('/auth/extension/revoke', {}, session.access)
    } finally {
      await forget(session.access)
    }
    return
  }
  if (!('job' in msg)) throw new Error('Unknown action')
  await verify(msg.key, msg.job.link)
  const job = fields(msg.job)
  if (msg.type === 'review') {
    const [tab] = await chrome.tabs.query({ active:true, currentWindow:true })
    if (tab?.id === undefined) throw new Error('Open a job first.')
    const [capture] = await chrome.scripting.executeScript({
      target: { tabId:tab.id },
      func: () => document.querySelector('#job-details, .description__text, .job__description, .posting-page .content, .posting-description, [data-automation-id="jobPostingDescription"], main #content')?.textContent?.trim().slice(0,20000) ?? '',
    })
    await verify(msg.key,job.link)
    return capture.result ?? ''
  }
  if (msg.type === 'tailor') {
    const target = await request('/saved-jobs/tailor', { ...job, reviewed:msg.reviewed, confirmed:true }, session.access)
    await verify(msg.key,job.link)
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
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (
      sender.id !== chrome.runtime.id ||
      sender.url !== chrome.runtime.getURL('popup.html') ||
      !validMessage(msg)
    )
      return false
    run(msg)
      .then((value) => reply({ value }))
      .catch(async (error) => {
        const message =
          error instanceof TypeError || error?.name === 'TimeoutError'
            ? 'Connection lost. Result unconfirmed. Retry safely.'
            : error.message
        reply({ error: message, disconnected: !(await current()) })
      })
    return true
  })
}
