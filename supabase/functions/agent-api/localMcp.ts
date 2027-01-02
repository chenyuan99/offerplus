import { ApiError, applicationsFor, validateFields } from '../_shared/agent/applications.ts'
import { hashToken } from '../_shared/agent/auth.ts'
import { cooldownsFor } from '../_shared/agent/cooldowns.ts'
import type { Rest } from '../_shared/agent/rest.ts'
import { submissionArgs } from '../_shared/submission.ts'
import { submission } from './submission.ts'

type Fields = Record<string, unknown>
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const writes = new Map([
  ['create_application', 'applications'],
  ['update_application', 'applications'],
  ['save_resume_version', 'snapshots'],
  ['record_resume_submission', 'receipts'],
])

function invalid(): never {
  throw new ApiError(400, 'Invalid MCP request')
}

function checkKeys(body: Fields, ...allowed: string[]) {
  if (Object.keys(body).some((key) => !allowed.includes(key))) invalid()
}

function id(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) invalid()
  return value
}

function application(fields: unknown, create: boolean) {
  const values = validateFields(fields, { requireCompany: create })
  if (Object.values(values).includes(null)) invalid()
  if (create && (!values.status || !values.date_applied || !values.job_title)) invalid()
  for (const name of ['job_title', 'company_name', 'date_applied']) {
    if (name in values && !values[name]?.trim()) invalid()
  }
  for (const link of [values.job_link, values.company_link]) {
    if (link && (!URL.canParse(link) || !/^https?:\/\//i.test(link))) invalid()
  }
  return values
}

function proposal(operation: string, body: Fields) {
  switch (operation) {
    case 'create_application':
      return application(body, true)
    case 'update_application':
      checkKeys(body, 'application_id', 'updates')
      return { application_id: id(body.application_id), updates: application(body.updates, false) }
    case 'save_resume_version':
      checkKeys(body, 'name', 'resume_text')
      if (
        typeof body.name !== 'string' || !body.name.trim() || body.name.length > 120 ||
        typeof body.resume_text !== 'string' || !body.resume_text.trim() || body.resume_text.length > 20000
      ) invalid()
      return body
    default:
      invalid()
  }
}

async function eligibility(rest: Rest, caller: { userId: string; keyId: string }, company: string) {
  const { state, blocked } = await cooldownsFor(rest, caller).eligibility(company)
  return { state, blocked }
}

async function rpc(rest: Rest, name: string, body: Fields) {
  const res = await rest.request('/rpc/mcp_' + name, { method: 'POST', body })
  if (!res.ok) throw new ApiError(502, 'Unavailable')
  return res.json()
}

//= openspec/changes/connect-local-mcp/specs/local-mcp-connection/spec.md#requirement-paired-access
//# Paired stdio SHALL use OS credential storage and expose only granted tools with server checks for ownership, expiry and revocation on every call.
export async function localMcp(rest: Rest, auth: string | null, operation: string, input: unknown) {
  const bearer = /^Bearer (mcp_[a-f0-9]{64})$/.exec(auth ?? '')?.[1]
  if (!bearer) throw new ApiError(401, 'Reconnect')
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid()
  const body = input as Fields
  const activate = operation === 'activate'
  if (activate && (typeof body.id !== 'string' || !uuid.test(body.id))) invalid()
  const grant = await rpc(rest, 'session', {
    p_hash: await hashToken(bearer),
    p_id: activate ? body.id : null,
    p_action: activate || operation === 'disconnect' ? operation : 'check',
  })
  if (!grant) throw new ApiError(401, 'Reconnect')
  if (operation === 'disconnect') return { revoked: true }
  const caller = { userId: grant.user_id, keyId: grant.id }
  if (!uuid.test(caller.userId) || !uuid.test(caller.keyId) || !Array.isArray(grant.scopes)) invalid()
  if (operation === 'activate' || operation === 'status') {
    return { id: grant.id, scopes: grant.scopes, expires_at: grant.expires_at }
  }
  if (writes.has(operation)) return requestChange(rest, grant, operation, body)
  return readRecord(rest, caller, operation, body)
}

async function readRecord(rest: Rest, caller: { userId: string; keyId: string }, operation: string, body: Fields) {
  switch (operation) {
    case 'list_applications':
      checkKeys(body, 'status', 'archived', 'limit')
      if (body.status !== undefined && typeof body.status !== 'string') invalid()
      return applicationsFor(rest, caller).list({
        status: body.status,
        archived: body.archived === true,
        limit: body.limit === undefined ? 25 : id(body.limit),
      })
    case 'get_application':
      checkKeys(body, 'id')
      return applicationsFor(rest, caller).get(id(body.id))
    case 'check_employer_cooldown':
      checkKeys(body, 'company')
      if (typeof body.company !== 'string') invalid()
      return eligibility(rest, caller, body.company)
    case 'list_resume_versions': {
      checkKeys(body)
      const res = await rest.request(
        '/resume_versions?user_id=eq.' + caller.userId +
          '&select=id,name,created_at,archived_at&order=created_at.desc&limit=100',
      )
      if (!res.ok) throw new ApiError(502, 'Unavailable')
      return res.json()
    }
    case 'get_resume_submission':
      checkKeys(body, 'application_id')
      return submission(rest, caller.userId, id(body.application_id))
  }
  throw new ApiError(403, 'Unsupported tool')
}

async function requestChange(rest: Rest, grant: { id: string; scopes: string[] }, operation: string, body: Fields) {
  const permission = writes.get(operation)
  if (!permission || !grant.scopes.includes(permission)) throw new ApiError(403, 'Permission required')
  const { confirm, idempotency_key, ...fields } = body
  if (confirm !== true || typeof idempotency_key !== 'string' || !uuid.test(idempotency_key)) invalid()
  if (operation === 'record_resume_submission') {
    const { application_id, ...receipt } = body
    id(application_id)
    if ('file_name' in receipt || !submissionArgs(receipt)) invalid()
  }
  const result = await rpc(rest, 'propose', {
    p_connection: grant.id,
    p_key: idempotency_key,
    p_operation: operation,
    p_payload: operation === 'record_resume_submission' ? fields : proposal(operation, fields),
  })
  if (!result) throw new ApiError(403, 'Unavailable')
  if (operation === 'record_resume_submission' && ['pending', 'approved'].includes(result.state)) {
    return { ...result, idempotency_key, provenance: 'text_only' }
  }
  return { ...result, idempotency_key }
}
