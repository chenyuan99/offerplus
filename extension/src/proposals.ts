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

export function proposals(fields: Field[], profile: Profile): Row[] {
  const first = read(profile, 'nameData.firstName') ? 'nameData.firstName' : 'first_name'
  const last = read(profile, 'nameData.lastName') ? 'nameData.lastName' : 'last_name'
  const names: Record<string, string[]> = {
    'nameData.firstName': [first],
    'nameData.lastName': [last],
    fullName: [first, last],
  }
  return fields.map((field) => {
    const source = field.source ?? ''
    const paths = names[source] ?? [source]
    const parts = paths.map((path) => read(profile, path))
    const value = field.reason || !parts.every(Boolean) ? '' : parts.join(' ')
    const reason = field.reason || (!value ? 'Missing from profile · complete manually' : undefined)
    const origin = paths.join(' + ').replace(/\.(\d+)\./, '[$1].')
    return { ...field, id: crypto.randomUUID(), reason, value, origin, include: !reason && !field.existing }
  })
}
export function approved(rows: Row[]): Answer[] {
  return rows.flatMap(({ include, value, existing, reason }, index) =>
    include && !reason && value.trim() ? [{ index, value: value.trim(), replace: existing === true }] : [],
  )
}
