import assert from 'node:assert/strict'
import { handle } from './handler.ts'

const config = { url: 'https://example.invalid', anon: 'public', service: 'private' }
const owner = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'

function request(id = owner, confirmation = 'DELETE') {
  return new Request(config.url, {
    method: 'POST', headers: { authorization: 'Bearer session' },
    body: JSON.stringify({ owner: id, confirmation, files: ['someone/else'] }),
  })
}

//= openspec/changes/prepare-ios-store/specs/store-accounts/spec.md#requirement-removal
//# The server SHALL require a recent verified session and remove only the confirmed account and its files.
Deno.test('deletion checks the session and verifies storage is empty before deleting Auth', async () => {
  const calls: string[] = []
  let reads = 0
  const result = await handle(request(owner.toUpperCase()), config, async (url, init) => {
    const path = new URL(String(url)).pathname
    calls.push(path)
    const admin = init?.method === 'DELETE'
    assert.equal(new Headers(init?.headers).get('authorization'), admin ? 'Bearer private' : 'Bearer session')
    if (path === '/auth/v1/user') return Response.json({ id: owner })
    if (!admin) return Response.json({ owner, files: reads++ ? [] : [
      { bucket_id: 'documents', name: owner + '/a.pdf' },
      { bucket_id: 'resumes', name: owner + '/sub/a.pdf' },
    ] })
    if (path.startsWith('/storage/')) {
      assert.deepEqual(JSON.parse(String(init?.body)).prefixes,
        [owner + (path.endsWith('documents') ? '/a.pdf' : '/sub/a.pdf')])
    }
    return Response.json({})
  })
  assert.deepEqual(await result.json(), { deleted: owner })
  assert.deepEqual(calls, ['/auth/v1/user', '/rest/v1/rpc/account_deletion_batch',
    '/storage/v1/object/documents', '/storage/v1/object/resumes',
    '/rest/v1/rpc/account_deletion_batch', '/auth/v1/admin/users/' + owner])
})

Deno.test('no deletion on invalid confirmation, wrong owner, stale session or untrusted paths', async () => {
  const cases = [
    [request(owner, 'delete'), {}, 400],
    [request('other'), {}, 403],
    [request(), null, 403],
    [request(), { owner, files: [{ bucket_id: 'documents', name: 'other/a.pdf' }] }, 502],
    [request(), { owner: 'other', files: [] }, 502],
  ] as const
  for (const [input, batch, status] of cases) {
    let attempted = false
    const result = await handle(input, config, async (url, init) => {
      if (init?.method === 'DELETE') attempted = true
      if (String(url).endsWith('/user')) return Response.json({ id: owner })
      return batch ? Response.json(batch) : new Response('', { status: 403 })
    })
    assert.equal(result.status, status)
    assert.equal(attempted, false)
  }
})

Deno.test('storage failure preserves the user and does not leak private details', async () => {
  let attempted = false
  const result = await handle(request(), config, async url => {
    if (String(url).includes('/admin/')) attempted = true
    if (String(url).endsWith('/user')) return Response.json({ id: owner })
    if (String(url).includes('/storage/')) throw new Error('private')
    return Response.json({ owner, files: [{ bucket_id: 'resumes', name: owner + '/a.pdf' }] })
  })
  assert.equal(attempted, false)
  assert.equal(result.status, 502)
  assert.equal((await result.text()).includes('private'), false)
})

Deno.test('missing or rejected authentication cannot reach storage or admin operations', async () => {
  let calls = 0
  const reject: typeof fetch = async () => {
    calls++
    return new Response('', { status: 401 })
  }
  const noToken = request()
  noToken.headers.delete('authorization')
  assert.equal((await handle(noToken, config, reject)).status, 401)
  assert.equal(calls, 0)
  assert.equal((await handle(request(), config, reject)).status, 401)
  assert.equal(calls, 1)
})

Deno.test('Auth must acknowledge hard deletion before returning a receipt', async () => {
  const result = await handle(request(), config, async (url, init) => {
    if (String(url).endsWith('/user')) return Response.json({ id: owner })
    if (String(url).includes('/rpc/')) return Response.json({ owner, files: [] })
    assert.deepEqual(JSON.parse(String(init?.body)), { should_soft_delete: false })
    return new Response('', { status: 500 })
  })
  assert.equal(result.status, 502)
  assert.equal((await result.json()).deleted, undefined)
})
