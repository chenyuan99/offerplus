declare const __WEB__: string
export const web = typeof __WEB__ === 'string' ? __WEB__ : 'https://www.offerplus.io'
export function apiOrigin() {
  const permission = chrome.runtime.getManifest().host_permissions?.[0]
  if (!permission?.endsWith('/*')) return
  const url = new URL(permission)
  if (url.protocol !== 'https:' || url.hostname.endsWith('.invalid') || url.hostname.includes('*')) return
  if (permission === url.origin + '/*') return url.origin
}

export type Job = { title: string; company: string; link: string; platform: string }
export type Listing = Job & {
  externalId: string
  sponsorship: string
  waiting?: boolean
  // URL evidence for manual Workday recovery only. Never used by Check or Save.
  formRequisition?: string
}
export type Snapshot = {
  listing: Listing
  key: string
  form?: boolean
  formId?: string
  applyPage?: boolean
  connected: boolean
  tabId: number
  windowId: number
  documentId: string
  connection?: string
  expires?: number
}
export type Destination = { application_id: number | null; saved_id: string | null; possible_id: number | null }
export type Checks = {
  history: { state?: string; application_id?: number; possible_id?: number; saved_id?: string }
  cooldown: { state: string }
  filings: { state?: string; employer?: string; filings?: number; first_date?: string; last_date?: string }
}
export type Message =
  | { type: 'panelGrant'; connection: string }
  | { type: 'capture' | 'connect' | 'disconnect' }
  | { type: 'check' | 'save'; key: string; job: Job }
  | { type: 'review'; key: string; job: Job }
  | { type: 'tailor'; key: string; job: Job; reviewed: string; confirmed: true; expected?: Destination }
  | { type: 'record'; key: string; job: Job; id: string; submitted: string; confirmed: true }

export function validMessage(input: Message) {
  if (!input || typeof input !== 'object') return false
  if (input.type === 'panelGrant') return typeof input.connection === 'string' && Boolean(input.connection)
  if (input.type === 'capture' || input.type === 'connect' || input.type === 'disconnect') return true
  if (!('job' in input) || !input.job || typeof input.key !== 'string') return false
  const { title, company, link, platform } = input.job
  if (![title, company, platform].every((x) => typeof x === 'string' && x.trim() && x.length <= 300)) return false
  if (typeof link !== 'string' || link.length > 2000 || !link.startsWith('https://')) return false
  if (input.type === 'review') return true
  if (input.type === 'tailor')
    return input.confirmed === true && typeof input.reviewed === 'string' && input.reviewed.length <= 20000
  if (input.type === 'record')
    return input.confirmed === true && /^[0-9a-f-]{36}$/.test(input.id) && Number.isFinite(Date.parse(input.submitted))
  return input.type === 'save' || input.type === 'check'
}
export function fields({ title, company, link, platform }: Job): Job {
  return { title: title.trim(), company: company.trim(), link, platform }
}

export function destination(history: Checks['history']): Destination {
  return {
    application_id: history.application_id ?? null,
    saved_id: history.saved_id ?? null,
    possible_id: history.possible_id ?? null,
  }
}
