import { localMcp } from './localMcp.ts'
import { saveVersion, submission } from './submission.ts'
import { maxBase64 } from '../_shared/submission.ts'
import { extensionRequest, saveBookmark, type ExtensionConfig } from './extension.ts'
import type { Rest } from '../_shared/agent/rest.ts'
import { authenticate, type Caller } from '../_shared/agent/auth.ts'
import { analyzeResume, MAX_RESUME_MATCH_TEXT_LENGTH } from '../_shared/resume-match.ts'
import { ApiError, applicationsFor } from '../_shared/agent/applications.ts'
import { cooldownsFor } from '../_shared/agent/cooldowns.ts'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })

async function readBody(req: Request): Promise<unknown> {
  try {
    return await req.json()
  } catch {
    throw new ApiError(400, 'Request body must be valid JSON')
  }
}

// Allow two fully escaped 20,000-character strings and the surrounding JSON fields.
const MAX_RESUME_BODY_BYTES = MAX_RESUME_MATCH_TEXT_LENGTH * 12 + 1024

async function readResumeBody(req: Request, limit = MAX_RESUME_BODY_BYTES): Promise<unknown> {
  if (!req.body) throw new ApiError(400, 'Request body must be a JSON object')
  const decoder = new TextDecoder()
  let bytes = 0
  let text = ''
  try {
    // Async iteration reads sequentially and cancels/releases the stream on early exit.
    for await (const value of req.body) {
      bytes += value.byteLength
      if (bytes > limit) {
        throw new ApiError(413, 'Resume request is too large')
      }
      text += decoder.decode(value, { stream: true })
    }
    return JSON.parse(text + decoder.decode())
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(400, 'Request body must be valid JSON')
  }
}

function resumeInput(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.length > MAX_RESUME_MATCH_TEXT_LENGTH || !value.trim()) {
    throw new ApiError(400, `${field} must be a nonblank string of at most ${MAX_RESUME_MATCH_TEXT_LENGTH} characters`)
  }
  return value
}

async function storedResume(rest: Rest, caller: Caller): Promise<string> {
  const scope = new URLSearchParams({
    id: `eq.${caller.userId}`,
    select: 'resume_text',
    limit: '1',
  })
  let rows
  try {
    const res = await rest.request(`/profiles?${scope}`)
    if (!res.ok) throw new Error('Profile unavailable')
    rows = await res.json()
  } catch {
    throw new ApiError(502, 'Could not read your stored resume')
  }
  if (!Array.isArray(rows) || typeof rows[0]?.resume_text !== 'string' || !rows[0].resume_text.trim()) {
    throw new ApiError(422, 'No stored resume text. Supply resume_text or upload a resume in OfferPlus.')
  }
  return resumeInput(rows[0].resume_text, 'resume_text')
}

//= openspec/changes/integrate-resumegpt/specs/resume-analysis/spec.md#requirement-agent-access
//# The system SHALL expose resume matching to authenticated Agent API and MCP clients using the same matching semantics as the web interface.
async function resumeAnalysis(req: Request, rest: Rest, caller: Caller) {
  const body = await readResumeBody(req)
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError(400, 'Request body must be a JSON object')
  }
  if (Object.keys(body).some(key => !['resume_text', 'job_description'].includes(key))) {
    throw new ApiError(400, 'Only resume_text and job_description are allowed')
  }
  const input = body as Record<string, unknown>
  const description = resumeInput(input.job_description, 'job_description')
  const resume = input.resume_text === undefined
    ? await storedResume(rest, caller)
    : resumeInput(input.resume_text, 'resume_text')
  return analyzeResume(resume, description)
}

async function handleExtension(req: Request, rest: Rest, path: string, config?: ExtensionConfig) {
  if (!config) return json({ error: 'Extension disabled' }, 503)
  try {
    const response = json(await extensionRequest(req, rest, path, config))
    response.headers.set('Cache-Control', 'no-store')
    return response
  } catch (e) {
    if (e instanceof ApiError) return json({ error: e.message }, e.status)
    return json({ error: 'Extension request failed' }, 502)
  }
}

const notFound = () => json({ error: 'Not found' }, 404)

async function applicationRoute(req: Request, url: URL, path: string, apps: ReturnType<typeof applicationsFor>) {
  if (path === '/applications') {
    if (req.method === 'POST') return json(await apps.create(await readBody(req)), 201)
    if (req.method !== 'GET') return notFound()
    return json(await apps.list({
      archived: url.searchParams.get('archived') === 'true',
      status: url.searchParams.get('status'),
      search: url.searchParams.get('search'),
      limit: url.searchParams.get('limit'),
    }))
  }
  const match = /^\/applications\/(\d{1,15})(\/restore|\/events)?$/.exec(path)
  if (!match) return notFound()
  const id = Number(match[1])
  const sub = match[2] ?? ''
  switch (req.method + sub) {
    case 'GET': return json(await apps.get(id))
    case 'PATCH': return json(await apps.update(id, await readBody(req)))
    case 'DELETE': return json(await apps.remove(id))
    case 'POST/restore': return json(await apps.restore(id))
    case 'GET/events': return json(await apps.events(id))
    default: return notFound()
  }
}

async function agentRoute(req: Request, url: URL, path: string, rest: Rest, caller: Caller) {
  const cooldowns = cooldownsFor(rest, caller)
  switch (req.method + ' ' + path) {
    case 'POST /saved-jobs': return json(await saveBookmark(req, rest, caller.userId, 'agent'))
    case 'POST /resume/versions': return json(await saveVersion(rest, caller.userId, await readResumeBody(req)), 201)
    case 'POST /resume/analyze': return json(await resumeAnalysis(req, rest, caller))
    case 'GET /cooldowns': return json(await cooldowns.list())
    case 'POST /cooldowns': return json(await cooldowns.upsert(await readBody(req)), 201)
    case 'GET /cooldowns/eligibility': return json(await cooldowns.eligibility(url.searchParams.get('company')))
  }
  const receipt = /^\/applications\/([1-9]\d{0,14})\/resume-submission$/.exec(path)
  if (receipt && ['GET','POST'].includes(req.method)) {
    const input = req.method === 'POST' ? await readResumeBody(req, maxBase64 + 16384) : undefined
    const response = json(await submission(rest, caller.userId, Number(receipt[1]), input))
    response.headers.set('Cache-Control', 'no-store')
    return response
  }
  const clear = /^\/cooldowns\/(\d{1,15})\/clear$/.exec(path)
  if (clear && req.method === 'POST') {
    return json(await cooldowns.clear(Number(clear[1]), await readBody(req)))
  }
  return applicationRoute(req, url, path, applicationsFor(rest, caller))
}

async function handleLocalMcp(req: Request, rest: Rest, path: string, authorization: string | null) {
  const headers = { ...CORS, 'Cache-Control': 'no-store' }
  try {
    if (req.method !== 'POST' || !path.startsWith('/mcp/')) throw new ApiError(401, 'Wrong audience')
    const result = await localMcp(rest, authorization, path.slice(5), await readResumeBody(req))
    return Response.json(result, { headers })
  } catch (error) {
    const status = error instanceof ApiError ? error.status : 502
    return Response.json({ error: 'Local MCP request unavailable' }, { status, headers })
  }
}

export async function handle(req: Request, rest: Rest, config?: ExtensionConfig): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })

  const url = new URL(req.url)
  const path = url.pathname.replace(/^\/(functions\/v1\/)?agent-api/, '').replace(/\/$/, '')
  //= openspec/changes/promote-saved-jobs/specs/saved-jobs/spec.md#requirement-cli-handoff
  //# A personal API key SHALL save only the selected role for the key owner, reuse the bookmark on retry and leave extension permissions unchanged.
  const authorization = req.headers.get('Authorization')
  // Never route a local credential to the broader personal-key or Chrome API.
  if (path.startsWith('/mcp/') || /^Bearer\s+mcp_/i.test(authorization ?? '')) {
    return handleLocalMcp(req, rest, path, authorization)
  }
  const keySave = req.method === 'POST' && path === '/saved-jobs' && authorization?.startsWith('Bearer op_')
  if (!keySave && /^\/(auth\/extension|saved-jobs|jobs\/check|h1b\/employer-summary)(\/|$)/.test(path)) {
    return handleExtension(req, rest, path, config)
  }

  if (/^Bearer\s+ext_/i.test(authorization ?? '')) {
    return json({ error: 'Extension token outside its scope' }, 401)
  }
  const caller = await authenticate(rest, authorization)
  if (!caller) return json({ error: 'Invalid or missing token' }, 401)

  try {
    return await agentRoute(req, url, path, rest, caller)
  } catch (e) {
    if (e instanceof ApiError) return json({ error: e.message }, e.status)
    // Do not include errors or data from resume analysis in logs.
    if (path.startsWith('/resume/') || path.endsWith('/resume-submission')) console.error('agent-api resume request failed')
    else console.error('agent-api unhandled error', e)
    return json({ error: 'Internal error' }, 500)
  }
}
