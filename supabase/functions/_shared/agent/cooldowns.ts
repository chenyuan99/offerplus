import type { Rest } from './rest.ts'
import type { Caller } from './auth.ts'
import { ApiError } from './applications.ts'

const COLUMNS = 'id,company_name,company_key,starts_on,eligible_on,reason,notes,cleared_at,created_at'
type Cooldown = {
  company_key: string
  starts_on: string
  eligible_on: string | null
  cleared_at: string | null
}
//= openspec/changes/add-employer-cooldowns/specs/employer-cooldowns/spec.md#requirement-date-boundaries
//# Eligibility SHALL block an active restriction with unknown expiry or a future eligible date and expire it on the eligible UTC date without submitting an application.
export function cooldownState(row: Cooldown, today = new Date().toISOString().slice(0, 10)) {
  if (row.cleared_at) return 'cleared'
  if (today < row.starts_on) return 'scheduled'
  if (row.eligible_on === null) return 'unknown_end'
  return today < row.eligible_on ? 'active' : 'expired'
}
function date(value: unknown, field: string): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ApiError(400, field + ' must be YYYY-MM-DD')
  }
  const parsed = new Date(value + 'T00:00:00Z')
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new ApiError(400, field + ' must be a valid date')
  }
  return value
}
function text(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new ApiError(400, field + ' must be nonempty and at most ' + max + ' characters')
  }
  return value.trim()
}
export function validateCooldown(body: unknown) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError(400, 'Expected JSON object')
  }
  const b = body as Record<string, unknown>
  if (
    Object.keys(b).some((key) =>
      !['company_name', 'starts_on', 'eligible_on', 'reason', 'notes'].includes(key)
    )
  ) throw new ApiError(400, 'Unknown field')
  const starts_on = date(b.starts_on, 'starts_on')
  const eligible_on = b.eligible_on == null ? null : date(b.eligible_on, 'eligible_on')
  if (eligible_on && eligible_on < starts_on) {
    throw new ApiError(400, 'eligible_on cannot precede starts_on')
  }
  return {
    company_name: text(b.company_name, 'company_name', 300),
    starts_on,
    eligible_on,
    reason: text(b.reason, 'reason', 2000),
    notes: b.notes == null || b.notes === '' ? null : text(b.notes, 'notes', 10000),
    cleared_at: null,
  }
}
export function cooldownsFor(rest: Rest, caller: Caller) {
  async function call(method: string, query: string, body?: unknown, prefer?: string) {
    const scope = 'user_id=eq.' + encodeURIComponent(caller.userId)
    const res = await rest.request(
      '/employer_cooldowns?' + (method === 'POST' ? query : scope + '&' + query),
      {
        method,
        body,
        headers: prefer ? { Prefer: prefer } : undefined,
      },
    )
    if (!res.ok) throw new ApiError(502, 'Cooldown database request failed')
    return await res.json()
  }
  const list = async () => {
    const rows = await call('GET', 'select=' + COLUMNS + '&order=starts_on.desc,id.desc')
    return rows.map((row: Cooldown) => ({ ...row, state: cooldownState(row) }))
  }
  return {
    list,
    async eligibility(company: string | null) {
      const key = text(company, 'company', 300).toLowerCase()
      const rows = await call('GET', 'select=' + COLUMNS + '&company_key=eq.' + encodeURIComponent(key))
      const row = rows[0] as Cooldown | undefined
      const state = row ? cooldownState(row) : 'untracked'
      if (state === 'active' || state === 'unknown_end') return { state, blocked: true, cooldown: row }
      const review = await rest.request('/rpc/cooldown_needs_review', {
        method: 'POST',
        body: { owner_id: caller.userId, company: key },
      })
      if (!review.ok) throw new ApiError(502, 'Could not verify employer eligibility')
      if (await review.json()) return { state: 'review_required', blocked: true }
      return row
        ? { state, blocked: false, cooldown: row }
        : { state, blocked: false, reminder: 'Check employer policy and aliases before applying.' }
    },
    //= openspec/changes/add-employer-cooldowns/specs/employer-cooldowns/spec.md#requirement-repeatable-updates
    //# Saving the same employer for one owner SHALL update a single record across retries and case changes.
    async upsert(body: unknown) {
      const fields = validateCooldown(body)
      const rows = await call('POST', 'on_conflict=user_id,company_key&select=' + COLUMNS, {
        ...fields,
        user_id: caller.userId,
      }, 'resolution=merge-duplicates,return=representation')
      return rows[0]
    },
    async clear(id: number, body: unknown) {
      if (!body || typeof body !== 'object' || (body as Record<string, unknown>).confirm !== true) {
        throw new ApiError(400, 'Explicit confirm=true is required')
      }
      const query = 'id=eq.' + id + '&select=' + COLUMNS
      const changed = await call('PATCH', query + '&cleared_at=is.null', {
        cleared_at: new Date().toISOString(),
      })
      if (changed[0]) return changed[0]
      const rows = await call('GET', query + '&cleared_at=not.is.null')
      if (!rows[0]) throw new ApiError(404, 'Cooldown not found')
      return rows[0]
    },
  }
}
