// No extraction, rendering or network requests. Check ZIP directory entries without inflating them.
export const maxOriginalBytes = 5 * 1024 * 1024
export const maxBase64 = Math.ceil(maxOriginalBytes / 3) * 4

function wordArchive(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  const short = (offset: number) => view.getUint16(offset, true)
  const long = (offset: number) => view.getUint32(offset, true)
  let end = bytes.length - 22
  const earliest = Math.max(0, bytes.length - 65557)
  while (end >= earliest && long(end) !== 0x06054b50) end--
  if (end < earliest || end + 22 + short(end + 20) !== bytes.length || long(0) !== 0x04034b50) return false
  let offset = long(end + 16)
  const count = short(end + 10)
  if (count > 2048 || offset + long(end + 12) !== end) return false
  const decoder = new TextDecoder()
  const entries = new Set<string>()
  let expanded = 0
  for (let i = 0; i < count; i++) {
    if (offset + 46 > end || long(offset) !== 0x02014b50 || short(offset + 8) & 1) return false
    expanded += long(offset + 24)
    if (expanded > 64 * 1024 * 1024) return false
    const length = short(offset + 28)
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + length))
    const local = long(offset + 42)
    if (
      local + 30 > offset ||
      long(local) !== 0x04034b50 ||
      short(local + 26) !== length ||
      local + 30 + length + short(local + 28) + long(offset + 20) > offset ||
      decoder.decode(bytes.subarray(local + 30, local + 30 + length)) !== name
    )
      return false
    entries.add(name)
    offset += 46 + length + short(offset + 30) + short(offset + 32)
  }
  return offset === end && entries.has('[Content_Types].xml') && entries.has('word/document.xml')
}

export function validOriginal(name: string, bytes: Uint8Array) {
  if (
    !bytes.length ||
    bytes.length > maxOriginalBytes ||
    name.length > 255 ||
    /[/\\\p{Cc}]/u.test(name) ||
    name.trim() !== name
  )
    return false
  if (/^.+\.docx$/i.test(name)) return wordArchive(bytes)
  const decoder = new TextDecoder()
  return (
    /^.+\.pdf$/i.test(name) &&
    /^%PDF-[12]\.\d/.test(decoder.decode(bytes.subarray(0, 8))) &&
    /%%EOF\s*$/.test(decoder.decode(bytes.subarray(-1024)))
  )
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fields = new Set([
  'version_id',
  'idempotency_key',
  'confirm',
  'occurred_on',
  'method',
  'requisition',
  'file_name',
  'file_base64',
  'sha256',
])
const required = (value: unknown) => typeof value === 'string' && value.trim().length > 0 && value.length <= 200

export function submissionArgs(body: unknown) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((key) => !fields.has(key)))
    return null
  const { version_id, idempotency_key, confirm, occurred_on, method, requisition, file_name, file_base64, sha256 } =
    body as Record<string, unknown>
  if (
    confirm !== true ||
    typeof version_id !== 'string' ||
    !uuid.test(version_id) ||
    typeof idempotency_key !== 'string' ||
    !uuid.test(idempotency_key) ||
    typeof occurred_on !== 'string' ||
    !/^\d{4}-\d\d-\d\d$/.test(occurred_on) ||
    !required(method) ||
    !required(requisition)
  )
    return null
  const day = new Date(occurred_on)
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== occurred_on || day.getTime() > Date.now())
    return null
  const args = {
    p_version: version_id,
    p_key: idempotency_key,
    p_confirm: true,
    p_date: occurred_on,
    p_method: method,
    p_requisition: requisition,
  }
  if (file_name === undefined && file_base64 === undefined && sha256 === undefined) return args
  if (
    typeof file_name !== 'string' ||
    typeof file_base64 !== 'string' ||
    file_base64.length > maxBase64 ||
    typeof sha256 !== 'string' ||
    !/^[a-f0-9]{64}$/i.test(sha256)
  )
    return null
  if (!validBase64(file_name, file_base64)) return null
  return { ...args, p_filename: file_name, p_base64: file_base64, p_sha256: sha256.toLowerCase() }
}

function validBase64(name: string, encoded: string) {
  try {
    const raw = atob(encoded)
    if (raw.length > maxOriginalBytes || btoa(raw) !== encoded) return false
    const bytes = new Uint8Array(raw.length)
    for (let index = 0; index < raw.length; index++) bytes[index] = raw.codePointAt(index) ?? 0
    return validOriginal(name, bytes)
  } catch {
    return false
  }
}
