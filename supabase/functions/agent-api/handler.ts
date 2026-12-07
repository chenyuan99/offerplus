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

async function readResumeBody(req: Request): Promise<unknown> {
  if (!req.body) throw new ApiError(400, 'Request body must be a JSON object')
  const reader = req.body.getReader()
  const decoder = new TextDecoder()
  let bytes = 0
  let text = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > MAX_RESUME_BODY_BYTES) {
        await reader.cancel().catch(() => {})
        throw new ApiError(413, 'Resume analysis request is too large')
      }
      text += decoder.decode(value, { stream: true })
    }
    return JSON.parse(text + decoder.decode())
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(400, 'Request body must be valid JSON')
  } finally {
    reader.releaseLock()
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

export async function handle(req: Request, rest: Rest): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })

  const caller = await authenticate(rest, req.headers.get('Authorization'))
  if (!caller) return json({ error: 'Invalid or missing token' }, 401)

  const apps = applicationsFor(rest, caller)
  const url = new URL(req.url)
  const path = url.pathname.replace(/^\/(functions\/v1\/)?agent-api/, '').replace(/\/$/, '')
  const match = /^\/applications\/(\d{1,15})(\/restore|\/events)?$/.exec(path)
  const id = match ? Number(match[1]) : null
  const sub = match?.[2]

  const cooldowns = cooldownsFor(rest, caller)
  try {
    if (path === '/resume/analyze' && req.method === 'POST') {
      return json(await resumeAnalysis(req, rest, caller))
    }
    if (path === '/cooldowns') {
      if (req.method === 'GET') return json(await cooldowns.list())
      if (req.method === 'POST') return json(await cooldowns.upsert(await readBody(req)), 201)
    }
    if (path === '/cooldowns/eligibility' && req.method === 'GET') {
      return json(await cooldowns.eligibility(url.searchParams.get('company')))
    }
    const cooldownMatch = /^\/cooldowns\/(\d{1,15})\/clear$/.exec(path)
    if (cooldownMatch && req.method === 'POST') {
      return json(await cooldowns.clear(Number(cooldownMatch[1]), await readBody(req)))
    }
    if (path === '/applications') {
      if (req.method === 'GET') {
        return json(await apps.list({
          status: url.searchParams.get('status'),
          search: url.searchParams.get('search'),
          limit: url.searchParams.get('limit'),
        }))
      }
      if (req.method === 'POST') return json(await apps.create(await readBody(req)), 201)
    }

    if (id !== null && !sub) {
      if (req.method === 'GET') return json(await apps.get(id))
      if (req.method === 'PATCH') return json(await apps.update(id, await readBody(req)))
      if (req.method === 'DELETE') return json(await apps.remove(id))
    }

    if (id !== null && sub === '/restore' && req.method === 'POST') return json(await apps.restore(id))
    if (id !== null && sub === '/events' && req.method === 'GET') return json(await apps.events(id))

    return json({ error: 'Not found' }, 404)
  } catch (e) {
    if (e instanceof ApiError) return json({ error: e.message }, e.status)
    // Do not include errors or data from resume analysis in logs.
    if (path === '/resume/analyze') console.error('agent-api resume analysis failed')
    else console.error('agent-api unhandled error', e)
    return json({ error: 'Internal error' }, 500)
  }
}
