type Config = { url: string; anon: string; service: string }
type FileRow = { bucket_id: string; name: string }
type Batch = { owner: string; files: FileRow[] }

function failure(status: number) {
  return Response.json({ error: status === 403 ? 'Sign in again' : 'Deletion incomplete' }, { status })
}

function groupFiles({ owner, files }: Batch) {
  const groups = new Map<string, string[]>()
  for (const { bucket_id, name } of files) {
    if (!['documents', 'resumes'].includes(bucket_id) || !name.startsWith(owner + '/') ||
        name.split('/').some(part => !part || part === '.' || part === '..')) {
      throw new Error('Unexpected storage object')
    }
    const paths = groups.get(bucket_id) ?? []
    paths.push(name)
    groups.set(bucket_id, paths)
  }
  return groups
}

type DeletionContext = {
  url: string
  user: HeadersInit
  admin: HeadersInit
  send: typeof fetch
}

async function removeFiles(batch: Batch, { url, admin, send }: DeletionContext) {
  for (const [bucket, prefixes] of groupFiles(batch)) {
    const removed = await send(url + '/storage/v1/object/' + bucket, {
      method: 'DELETE', headers: admin, body: JSON.stringify({ prefixes }),
    })
    if (!removed.ok) throw new Error('Storage deletion failed')
  }
}

async function deleteVerifiedAccount(id: string, context: DeletionContext) {
  const { url, user, admin, send } = context
  // Re-read under the user's session until Storage confirms deletion.
  // Limit retries if another device keeps uploading.
  for (let index = 0; index < 50; index++) {
    const response = await send(url + '/rest/v1/rpc/account_deletion_batch', {
      method: 'POST', headers: user, body: '{}',
    })
    if (!response.ok) return failure([401, 403].includes(response.status) ? 403 : 502)
    const batch: Batch = await response.json()
    if (batch.owner !== id || !Array.isArray(batch.files)) return failure(502)
    if (batch.files.length === 0) {
      const deleted = await send(url + '/auth/v1/admin/users/' + encodeURIComponent(id), {
        method: 'DELETE', headers: admin, body: JSON.stringify({ should_soft_delete: false }),
      })
      if (!deleted.ok) return failure(502)
      return Response.json({ deleted: id })
    }
    await removeFiles(batch, context)
  }
  return failure(502)
}

//= openspec/changes/prepare-ios-store/specs/store-accounts/spec.md#requirement-removal
//# The server SHALL require a recent verified session and remove only the confirmed account and its files.
export async function handle(request: Request, config: Config, send: typeof fetch = fetch) {
  if (request.method !== 'POST') return failure(405)
  const authorization = request.headers.get('authorization')
  if (!authorization?.startsWith('Bearer ')) return failure(401)
  const body = await request.json().catch(() => null)
  if (body?.confirmation !== 'DELETE' || typeof body.owner !== 'string') return failure(400)

  const user = { apikey: config.anon, authorization, 'Content-Type': 'application/json' }
  const admin = { apikey: config.service, authorization: 'Bearer ' + config.service, 'Content-Type': 'application/json' }
  try {
    const account = await send(config.url + '/auth/v1/user', { headers: user })
    if (!account.ok) return failure(401)
    const { id } = await account.json()
    if (!id || id !== body.owner.toLowerCase()) return failure(403)

    return await deleteVerifiedAccount(id, { url: config.url, user, admin, send })
  } catch {
    // Server errors can contain private object names or credentials.
    return failure(502)
  }
}
