import type { Answer, Field } from './applicationForm'
import type { ImportedProfile, ProfileFormData } from '../../frontend/src/types/profile'

export type Profile = Partial<ImportedProfile & ProfileFormData>
export type Row = Field & { id: string; value: string; include: boolean; origin: string }

function read(profile: Profile, path: string): string {
  const result = path.split('.').reduce<unknown>((obj, key) => {
    if (obj && typeof obj === 'object' && Object.hasOwn(obj, key))
      return (obj as Record<string, unknown>)[key]
  }, profile)
  return typeof result === 'string' && result.length <= 300 && !/[\r\n]/.test(result) ? result.trim() : ''
}

function identity(group: string) {
  return group === 'jobData' ? 'company' : 'school'
}

function uniqueAnchor(profile: Profile, group: string, value: string) {
  const records = group === 'jobData' ? profile.jobData : profile.educationData
  return (
    Array.isArray(records) &&
    records.filter((_, i) => read(profile, group + '.' + i + '.' + identity(group)) === value).length === 1
  )
}

function rowState(key: string, members: Field[], profile: Profile) {
  const group = key.split('.')[0]
  const anchor = members.find((field) => field.source === key + '.' + identity(group))
  if (!anchor || members.some((field) => field.unverifiedRow || field.reason)) return 'conflict'
  const existing = members.filter((field) => field.existing)
  if (!existing.length) return 'empty'
  const aligned = existing.every((field) => field.currentValue === read(profile, field.source!))
  if (!aligned || !anchor.currentValue || !uniqueAnchor(profile, group, anchor.currentValue))
    return 'conflict'
  return 'verified'
}

//= openspec/changes/add-reviewed-autofill/specs/reviewed-autofill/spec.md#requirement-repeated-record-identity
//# The panel SHALL withhold ambiguous employment and education rows when existing answers do not identify a unique matching profile record.
function manualGroups(fields: Field[], profile: Profile) {
  const rows = new Map<string, Field[]>()
  const manual = new Set<string>()
  const conflicts = new Set<string>()
  for (const field of fields) {
    const [group, index] = (field.unverifiedRow ?? field.source ?? '').split('.')
    if (!/^\d+$/.test(index)) continue
    const key = group + '.' + index
    rows.set(key, [...(rows.get(key) ?? []), field])
  }
  const empty = new Set<string>()
  for (const [key, members] of rows) {
    const state = rowState(key, members, profile)
    if (state === 'empty') empty.add(key)
    if (state === 'conflict') {
      manual.add(key)
      conflicts.add(key.split('.')[0])
    }
  }
  // A displaced employer or school might otherwise be inserted again into an empty peer.
  for (const key of empty) if (conflicts.has(key.split('.')[0])) manual.add(key)
  return manual
}

function sourceName(source: string, label: string) {
  if (source === 'fullName') return 'Name › First and last name'
  if (source.startsWith('nameData.')) return 'Name › ' + label
  if (source.startsWith('contactData.')) return 'Contact › ' + label
  if (source.startsWith('jobData.')) return label.replace('Job ', 'Work history ').replace(' · ', ' › ')
  if (source.startsWith('educationData.')) return label.replace(' · ', ' › ')
  return 'Professional links › ' + label
}

export function proposals(fields: Field[], profile: Profile): Row[] {
  const first = read(profile, 'nameData.firstName') ? 'nameData.firstName' : 'first_name'
  const last = read(profile, 'nameData.lastName') ? 'nameData.lastName' : 'last_name'
  const names: Record<string, string[]> = {
    'nameData.firstName': [first],
    'nameData.lastName': [last],
    fullName: [first, last],
  }
  const manual = manualGroups(fields, profile)
  return fields.map(({ label, source: fieldSource, existing, reason: issue, currentValue }) => {
    const key = fieldSource?.split('.').slice(0, 2).join('.') ?? ''
    const field = {
      label,
      source: fieldSource,
      existing,
      reason: manual.has(key) ? 'Check row order · complete manually' : issue,
    }
    const source = field.source ?? ''
    const paths = names[source] ?? [source]
    const parts = paths.map((path) => read(profile, path))
    const value = field.reason || !parts.every(Boolean) ? '' : parts.join(' ')
    const reason = field.reason || (!value ? 'Missing from profile · complete manually' : undefined)
    const origin = sourceName(source, label)
    return {
      ...field,
      currentValue: reason ? undefined : currentValue,
      id: crypto.randomUUID(),
      reason,
      value,
      origin,
      include: !reason && !field.existing,
    }
  })
}
export function approved(rows: Row[]): Answer[] {
  return rows.flatMap(({ include, value, existing, reason }, index) =>
    include && !reason && value.trim() ? [{ index, value: value.trim(), replace: existing === true }] : [],
  )
}
