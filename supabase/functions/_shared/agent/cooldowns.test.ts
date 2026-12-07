import assert from 'node:assert/strict'
import { cooldownState, validateCooldown } from './cooldowns.ts'
const row = {
  company_key: 'example',
  starts_on: '2026-01-01',
  eligible_on: '2026-02-01',
  cleared_at: null,
}
//= openspec/changes/add-employer-cooldowns/specs/employer-cooldowns/spec.md#requirement-date-boundaries
//# Eligibility SHALL block an active restriction with unknown expiry or a future eligible date and expire it on the eligible UTC date without submitting an application.
Deno.test('cooldown date boundary and unknown expiry', () => {
  assert.equal(cooldownState(row, '2026-01-31'), 'active')
  assert.equal(cooldownState(row, '2026-02-01'), 'expired')
  assert.equal(cooldownState(row, '2025-12-31'), 'scheduled')
  assert.equal(cooldownState({ ...row, eligible_on: null }, '2026-02-01'), 'unknown_end')
  assert.equal(cooldownState({ ...row, cleared_at: '2026-01-03T00:00:00Z' }, '2026-01-04'), 'cleared')
})
Deno.test('validate dates and prohibit owner override', () => {
  const valid = {
    company_name: ' Example ',
    starts_on: '2026-01-01',
    eligible_on: null,
    reason: 'Confirmed by recruiter',
  }
  assert.equal(validateCooldown(valid).company_name, 'Example')
  assert.throws(() => validateCooldown({ ...valid, starts_on: '2026-02-30' }))
  assert.throws(() => validateCooldown({ ...valid, eligible_on: '2025-01-01' }))
  assert.throws(() => validateCooldown({ ...valid, user_id: 'other' }))
})
