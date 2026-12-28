import type { Rest } from '../_shared/agent/rest.ts'
import { hashToken } from '../_shared/agent/auth.ts'
import { cooldownsFor } from '../_shared/agent/cooldowns.ts'
import { ApiError } from '../_shared/agent/applications.ts'

export type ExtensionConfig = {
  redirects: string[]
  user: (token: string) => Promise<string | null>
}
type Fields = Record<string, unknown>
const scopes = [
  'applications:read',
  'applications:create',
  'saved_jobs:read',
  'saved_jobs:write',
  'resume_description:write',
  'resume_panel:read',
  'cooldowns:read',
  'h1b:read',
]
const invalid = () => new ApiError(401, 'Connect OfferPlus again')
const unavailable = () => new ApiError(502, 'Check unavailable')
const token = () => (crypto.randomUUID() + crypto.randomUUID()).replaceAll('-', '')
const active = () => 'expires_at=gt.' + encodeURIComponent(new Date().toISOString())
const expires = (seconds: number) => new Date(Date.now() + seconds * 1000).toISOString()

export async function pkce(verifier: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
  return btoa(String.fromCodePoint(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
}
function field(value: unknown, max = 300) {
  if (typeof value !== 'string' || !value.trim() || value.length > max)
    throw new ApiError(400, 'Invalid field')
  return value.trim()
}
async function parse(req: Request, limit = 8192): Promise<Fields> {
  const raw = await req.text()
  if (raw.length > limit) throw new ApiError(413, 'Request too large')
  try {
    const data = JSON.parse(raw)
    if (data && typeof data === 'object' && !Array.isArray(data)) return data
  } catch {
    /* invalid JSON */
  }
  throw new ApiError(400, 'Invalid request')
}
async function data(res: Response) {
  if (!res.ok) throw unavailable()
  return res.json()
}
function callback(config: ExtensionConfig, uri: unknown) {
  if (
    typeof uri !== 'string' ||
    !/^https:\/\/[a-p]{32}\.chromiumapp\.org\/offerplus$/.test(uri) ||
    !config.redirects.includes(uri)
  )
    throw new ApiError(403, 'Unregistered Chrome extension')
  return uri
}
async function authorize(rest: Rest, config: ExtensionConfig, bearer: string, body: Fields) {
  const redirect_uri = callback(config, body.redirect_uri)
  const challenge = field(body.challenge)
  if (!/^[\w-]{43}$/.test(challenge)) throw new ApiError(400, 'Invalid challenge')
  const user_id = await config.user(bearer)
  if (!user_id) throw invalid()
  const code = token()
  await data(
    await rest.request('/extension_grants', {
      method: 'POST',
      body: {
        user_id,
        redirect_uri,
        challenge,
        scopes,
        code_hash: await hashToken(code),
        expires_at: expires(90),
      },
    }),
  )
  return { code }
}
async function exchange(rest: Rest, config: ExtensionConfig, body: Fields) {
  const uri = callback(config, body.redirect_uri)
  const challenge = await pkce(field(body.verifier))
  const digest = await hashToken(field(body.code))
  const access = 'ext_' + token()
  const expires_at = expires(3600)
  // Atomic conditional update consumes the code exactly once.
  const path = `/extension_grants?code_hash=eq.${digest}&challenge=eq.${challenge}&redirect_uri=eq.${encodeURIComponent(uri)}&${active()}&select=id`
  const rows = await data(
    await rest.request(path, {
      method: 'PATCH',
      body: {
        code_hash: null,
        token_hash: await hashToken(access),
        expires_at,
      },
    }),
  )
  if (!rows[0]) throw invalid()
  return { access, expires_at }
}

function jobFields(body: Fields) {
  const link = field(body.link, 2000)
  let url: URL
  try {
    url = new URL(link)
  } catch {
    throw new ApiError(400, 'Invalid listing URL')
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash)
    throw new ApiError(400, 'Invalid listing URL')
  return { link: url.href, company: field(body.company), title: field(body.title) }
}

async function rpc(rest: Rest, name: string, body: Fields) {
  return data(
    await rest.request('/rpc/' + name, {
      method: 'POST',
      body,
      headers: { 'x-offerplus-source': 'chrome-extension' },
    }),
  )
}
export async function saveBookmark(req: Request, rest: Rest, owner: string, client: 'extension' | 'agent') {
  const body = await parse(req)
  const job = jobFields(body)
  const cli = client === 'agent' && req.headers.get('User-Agent') === 'swelist'
  const source = cli ? 'swelist' : 'Agent API'
  const agentChannel = cli ? 'swelist' : 'agent-api'
  const platform = client === 'extension' ? field(body.platform, 40) : source
  const row = await data(await rest.request('/rpc/save_posting', {
    method: 'POST',
    body: { owner_id: owner, ...job, platform },
    headers: { 'x-offerplus-source': client === 'extension' ? 'chrome-extension' : agentChannel },
  }))
  const id = (Array.isArray(row) ? row[0] : row)?.id
  if (!id) throw unavailable()
  return { id }
}

async function partial(request: Promise<unknown>) {
  try {
    return await request
  } catch {
    return { state: 'unavailable' }
  }
}
async function checks(rest: Rest, caller: { userId: string; keyId: string }, body: Fields) {
  const job = jobFields(body)
  const [history, cooldown, filings] = await Promise.all([
    partial(rpc(rest, 'posting_history', { owner_id: caller.userId, ...job })),
    partial(
      cooldownsFor(rest, caller)
        .eligibility(job.company)
        .then(({ state }) => ({ state })),
    ),
    partial(rpc(rest, 'employer_filings', { company: job.company })),
  ])
  return { history, cooldown, filings }
}

async function transfer(req: Request, rest: Rest, path: string, owner_id: string, allowed: string[]) {
  const body = await parse(req, 130000)
  if (body.confirmed !== true || typeof body.reviewed !== 'string' || body.reviewed.length > 20000)
    throw new ApiError(400, 'Review the description first')
  const args = { owner_id, ...jobFields(body), platform: field(body.platform, 40), reviewed: body.reviewed }
  if (path === '/saved-jobs/tailor') return rpc(rest, 'tailor_posting', args)
  requireScopes(allowed, 'saved_jobs:read')
  if (!body.expected || typeof body.expected !== 'object') throw new ApiError(400, 'Check the job first')
  const response = await rest.request('/rpc/tailor_reviewed_posting', {
    method: 'POST',
    body: { ...args, expected: body.expected },
    headers: { 'x-offerplus-source': 'chrome-extension' },
  })
  if (response.status === 409) throw new ApiError(409, 'Review the destination again')
  return data(response)
}

function requireScopes(granted: string[], ...needed: string[]) {
  if (!needed.every((s) => granted.includes(s))) throw new ApiError(403, 'Insufficient scope')
}

//= openspec/changes/add-chrome-extension/specs/chrome-extension/spec.md#requirement-account-authorization
//# The system SHALL bind extension access to the consenting account and enforce the approved scopes and session lifetime on each operation.
export async function extensionRequest(req: Request, rest: Rest, path: string, config: ExtensionConfig) {
  if (!config.redirects.length) throw new ApiError(503, 'Extension access disabled')
  const bearer = /^Bearer (.+)$/.exec(req.headers.get('Authorization') ?? '')?.[1] ?? ''
  const op = req.method + ' ' + path
  if (op === 'POST /auth/extension/authorize') return authorize(rest, config, bearer, await parse(req))
  if (op === 'POST /auth/extension/exchange') return exchange(rest, config, await parse(req))
  if (!/^ext_[a-f0-9]{64}$/.test(bearer)) throw invalid()
  const query = `/extension_grants?token_hash=eq.${await hashToken(bearer)}&${active()}`
  const [grant] = await data(await rest.request(query + '&select=id,user_id,scopes,redirect_uri'))
  if (!grant || !config.redirects.includes(grant.redirect_uri)) throw invalid()
  const { user_id: owner_id, scopes: allowed } = grant
  switch (op) {
    case 'POST /auth/extension/panel':
      requireScopes(allowed, 'resume_panel:read', 'applications:read', 'saved_jobs:read')
      return { grantId: grant.id }
    case 'POST /auth/extension/revoke':
      await data(await rest.request(query, { method: 'DELETE' }))
      return { revoked: true }
    case 'POST /jobs/check':
      requireScopes(allowed, 'applications:read', 'saved_jobs:read', 'cooldowns:read', 'h1b:read')
      return checks(rest, { userId: owner_id, keyId: grant.id }, await parse(req))
    case 'GET /h1b/employer-summary':
      requireScopes(allowed, 'h1b:read')
      return rpc(rest, 'employer_filings', { company: field(new URL(req.url).searchParams.get('company')) })
    case 'GET /saved-jobs':
      requireScopes(allowed, 'saved_jobs:read')
      return data(
        await rest.request(
          `/saved_jobs?user_id=eq.${owner_id}&select=id,job_title,company_name,job_url,application_id&order=created_at.desc`,
        ),
      )
    case 'POST /saved-jobs/tailor-reviewed':
    case 'POST /saved-jobs/tailor': {
      requireScopes(allowed, 'saved_jobs:write', 'applications:read', 'resume_description:write')
      return transfer(req, rest, path, owner_id, allowed)
    }
    case 'POST /saved-jobs': {
      requireScopes(allowed, 'saved_jobs:write')
      return saveBookmark(req, rest, owner_id, 'extension')
    }
  }
  const match = /^POST \/saved-jobs\/([a-f0-9-]{36})\/apply$/.exec(op)
  if (!match) throw new ApiError(404, 'Not found')
  requireScopes(allowed, 'saved_jobs:write', 'applications:create', 'applications:read')
  const body = await parse(req)
  const submitted = field(body.submitted)
  if (
    body.confirmed !== true ||
    !Number.isFinite(Date.parse(submitted)) ||
    Date.parse(submitted) > Date.now()
  ) {
    throw new ApiError(400, 'Confirm a past submission')
  }
  const id = await rpc(rest, 'record_posting', { owner_id, bookmark: match[1], submitted })
  if (!id) throw new ApiError(404, 'Bookmark not found')
  return { id }
}
