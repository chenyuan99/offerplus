import { ApiError } from '../_shared/agent/applications.ts'
import type { Rest } from '../_shared/agent/rest.ts'
import { submissionArgs } from '../_shared/submission.ts'

export async function saveVersion(rest: Rest, owner: string, body: unknown) {
  const { confirm, name, resume_text } = (body ?? {}) as Record<string, unknown>
  if (
    confirm !== true ||
    Object.keys(body as object).length !== 3 ||
    typeof name !== 'string' ||
    !name.trim() ||
    name.length > 120 ||
    typeof resume_text !== 'string' ||
    !resume_text.trim() ||
    resume_text.length > 20000
  ) {
    throw new ApiError(400, 'Confirm a named resume snapshot with up to 20000 characters')
  }
  const response = await rest.request('/resume_versions?select=id,name', {
    method: 'POST',
    body: { user_id: owner, name, resume_text },
  })
  if (!response.ok) throw new ApiError(502, 'Could not save resume version')
  return (await response.json())[0]
}

export async function submission(rest: Rest, owner: string, application: number, body?: unknown) {
  const recording = body !== undefined
  const args = recording ? submissionArgs(body) : {}
  if (!args) throw new ApiError(400, 'Check consent, receipt fields and original file')
  const response = await rest.request(recording ? '/rpc/record_resume_submission' : '/rpc/get_resume_submission', {
    method: 'POST',
    body: { p_owner: owner, p_application: application, ...args },
  })
  if (response.status === 409) throw new ApiError(409, 'Receipt key conflict')
  if (response.status === 400) throw new ApiError(400, 'Check submission details and SHA-256')
  if (!response.ok) throw new ApiError(502, 'Submission unavailable')
  const result = await response.json()
  if (!result) throw new ApiError(404, 'Application or version unavailable')
  return result
}
