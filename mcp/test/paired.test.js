import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { handle } from '../../supabase/functions/agent-api/handler.ts';
import { fakePostgrest } from '../../supabase/functions/_shared/agent/testing/fake_postgrest.ts';
import { manage, project } from '../src/connection.js';

const owner = crypto.randomUUID(),
  other = crypto.randomUUID(),
  id = crypto.randomUUID();
const digest = (value) => createHash('sha256').update(value).digest('hex');
const token = 'mcp_' + 'f'.repeat(64);

function fixture() {
  const fake = fakePostgrest({
    applications: [
      { id: 1, user_id: owner, job_title: 'Test job', is_archived: false, deleted_at: null },
      { id: 2, user_id: other, job_title: 'Other', is_archived: false, deleted_at: null },
    ],
    resume_versions: [{ id: crypto.randomUUID(), user_id: owner, name: 'Test snapshot', resume_text: 'private' }],
  });
  const state = { scopes: [], active: true, hash: digest(token), requests: [], failure: false };
  const rest = {
    async request(path, options) {
      const body = options?.body;
      if (path === '/rpc/mcp_session') {
        if (body.p_hash !== state.hash || !state.active) return Response.json(null);
        if (body.p_action === 'disconnect') state.active = false;
        return Response.json({ id, user_id: owner, scopes: state.scopes });
      }
      if (state.failure) throw Error('private upstream details');
      if (path === '/rpc/mcp_propose') {
        state.requests.push(body);
        return Response.json(state.outcome ?? { state: 'pending' });
      }
      if (path === '/rpc/get_resume_submission' && body.p_owner === owner) return Response.json({ submission: null });
      return fake.rest.request(path, options);
    },
  };
  return { state, rest };
}

async function loopback(t, rest) {
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const response = await handle(
      new Request('http://localhost' + req.url, {
        method: req.method,
        body,
        headers: { Authorization: req.headers.authorization },
      }),
      rest,
    );
    res.writeHead(response.status);
    res.end(await response.text());
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return 'http://127.0.0.1:' + server.address().port;
}

// Replace just the Keychain subprocess, even on machines with a built helper.
async function stdio(t, origin, allowRead = true) {
  const mock = `import cp from 'node:child_process'; import {syncBuiltinESMExports} from 'node:module';
    cp.spawnSync=(_,args)=>({status:args[0]==='read' && ${allowRead}?0:1,stdout:'mcp_'+'f'.repeat(64)});
    syncBuiltinESMExports();`;
  const transport = new StdioClientTransport({
    command: process.execPath,
    stderr: 'pipe',
    args: [
      '--import',
      'data:text/javascript,' + encodeURIComponent(mock),
      fileURLToPath(new URL('../src/index.js', import.meta.url)),
      '--paired',
      origin,
    ],
    env: { OFFERSPLUS_ACCESS_TOKEN: 'legacy-fixture', OFFERPLUS_API_KEY: 'other-fixture' },
  });
  let diagnostic = '';
  transport.stderr.on('data', (chunk) => {
    diagnostic += chunk;
  });
  const client = new Client({ name: 'audit', version: '1' });
  t.after(async () => {
    await client.close();
    assert.doesNotMatch(diagnostic, /mcp_f{64}|legacy-fixture|other-fixture|private upstream/);
  });
  await client.connect(transport);
  return {
    describe: async (name) => (await client.listTools()).tools.find((tool) => tool.name === name)?.description,
    tools: async () => (await client.listTools()).tools.map((tool) => tool.name).sort(),
    call: async (name, args = {}, error = false) => {
      const response = await client.callTool({ name, arguments: args });
      assert.equal(!!response.isError, error);
      assert.doesNotMatch(response.content[0].text, /mcp_f{64}|legacy-fixture|private upstream/);
      return error ? response.content[0].text : JSON.parse(response.content[0].text);
    },
  };
}

//= openspec/changes/connect-local-mcp/specs/local-mcp-connection/spec.md#requirement-paired-access
//# Paired stdio SHALL use OS credential storage and expose only granted tools with server checks for ownership, expiry and revocation on every call.
test('paired stdio and real Agent API enforce account, permissions, redaction and restart', async (t) => {
  const { state, rest } = fixture();
  const origin = await loopback(t, rest);
  const reader = await stdio(t, origin);
  const read = [
    'check_employer_cooldown',
    'get_application',
    'get_resume_submission',
    'list_applications',
    'list_resume_versions',
  ];
  assert.deepEqual(await reader.tools(), read);
  assert.deepEqual(await reader.call('list_applications'), [{ id: 1, job_title: 'Test job' }]);
  await reader.call('get_application', { id: 2 }, true);
  assert.equal((await reader.call('check_employer_cooldown', { company: 'New' })).state, 'untracked');
  assert.deepEqual(await reader.call('get_resume_submission', { application_id: 1 }), { submission: null });
  const [version] = await reader.call('list_resume_versions');
  assert.equal(version.resume_text, undefined);
  const post = (path, auth = token, body = {}) =>
    fetch(origin + '/agent-api/' + path, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + auth },
      body: JSON.stringify(body),
    });
  assert.equal((await post('mcp/create_application')).status, 403);
  assert.equal((await post('mcp/status', 'op_fixture')).status, 401);
  assert.equal((await post('mcp/status', 'ext_fixture')).status, 401);
  assert.equal((await post('applications')).status, 401);
  state.scopes = ['snapshots'];
  const limited = await stdio(t, origin);
  assert.deepEqual(await limited.tools(), [...read, 'save_resume_version']);
  state.scopes = ['applications', 'receipts', 'snapshots'];
  const writer = await stdio(t, origin);
  const job = {
    company_name: 'Test',
    job_title: 'Test role',
    job_link: '',
    company_link: '',
    status: 'applied',
    date_applied: '2025-01-01T00:00:00Z',
  };
  const receipt = {
    application_id: 1,
    version_id: version.id,
    occurred_on: '2025-01-01',
    method: 'Portal',
    requisition: 'Test',
  };
  for (const [name, args] of Object.entries({
    create_application: job,
    update_application: { application_id: 1, updates: { status: 'oa' } },
    save_resume_version: { name: 'Test', resume_text: 'Synthetic' },
    record_resume_submission: receipt,
  })) {
    const input = { ...args, idempotency_key: crypto.randomUUID() };
    await writer.call(name, input, true);
    assert.equal((await post('mcp/' + name, token, input)).status, 400);
    assert.equal((await post('mcp/' + name, token, { ...input, confirm: true, user_id: other })).status, 400);
    assert.equal((await writer.call(name, { ...input, confirm: true })).state, 'pending');
  }
  assert.equal(state.requests.length, 4);
  assert.ok(state.requests.every((request) => request.p_connection === id));
  state.failure = true;
  await writer.call('list_applications', {}, true);
  state.failure = false;
  state.scopes = [];
  await writer.call('create_application', { ...job, confirm: true, idempotency_key: crypto.randomUUID() }, true);
  state.active = false;
  await writer.call('list_applications', {}, true);
  await assert.rejects(stdio(t, origin));
});

test('denying a Keychain read stops stdio before any request and allows a fresh start', async (t) => {
  const { rest } = fixture();
  const request = t.mock.method(rest, 'request');
  const origin = await loopback(t, rest);
  await assert.rejects(stdio(t, origin, false));
  assert.equal(request.mock.callCount(), 0);
  const reader = await stdio(t, origin);
  assert.deepEqual(await reader.call('list_applications'), [{ id: 1, job_title: 'Test job' }]);
  assert.ok(request.mock.callCount() > 0);
});

test('paired receipts reject originals and identify text-only requests before and after approval', async (t) => {
  const { state, rest } = fixture();
  state.scopes = ['receipts'];
  const origin = await loopback(t, rest);
  const client = await stdio(t, origin);
  const name = 'record_resume_submission';
  const receipt = {
    confirm: true,
    application_id: 1,
    version_id: crypto.randomUUID(),
    idempotency_key: crypto.randomUUID(),
    occurred_on: '2025-01-01',
    method: 'Portal',
    requisition: 'Test',
  };
  const pdf = Buffer.from('%PDF-1.4\n%%EOF');
  const original = { ...receipt, file_name: 'test.pdf', file_base64: pdf.toString('base64'), sha256: digest(pdf) };
  assert.match(await client.call(name, original, true), /Unrecognized keys/);
  const rejected = await fetch(origin + '/agent-api/mcp/' + name, {
    method: 'POST',
    headers: { authorization: 'Bearer ' + token },
    body: JSON.stringify(original),
  });
  assert.equal(rejected.status, 400);
  assert.deepEqual(state.requests, []);
  assert.match(await client.describe(name), /text only/i);
  const proposed = await client.call(name, receipt);
  assert.equal(proposed.state, 'pending');
  assert.equal(proposed.provenance, 'text_only');
  assert.match(proposed.message, /text only/i);
  state.outcome = { state: 'approved', recorded_event_id: crypto.randomUUID() };
  const approved = await client.call(name, receipt);
  assert.equal(approved.recorded_event_id, state.outcome.recorded_event_id);
  assert.equal(approved.provenance, 'text_only');
  assert.match(approved.message, /text only/i);
  assert.deepEqual(state.requests[0], state.requests[1]);
});

test('local setup cancels, reconnects after expiry, and removes revoked credentials', async (t) => {
  const { state, rest } = fixture();
  const origin = await loopback(t, rest);
  for (const url of ['http://example.invalid', 'https://name@example.invalid', 'https://example.invalid/path'])
    assert.throws(() => project(url));
  let stored;
  const store = (action, site, input) => {
    assert.equal(site, origin);
    if (action === 'read') return stored;
    stored = input;
  };
  await assert.rejects(
    manage('connect', origin, store, async () => ''),
    /Cancelled/,
  );
  assert.equal(stored, undefined);
  const approve = async (hash) => {
    state.active = true;
    state.hash = hash;
    return id;
  };
  await manage('connect', origin, store, approve);
  const initial = stored;
  await assert.rejects(manage('connect', origin, store, approve), /Disconnect the existing/);
  state.active = false;
  await manage('connect', origin, store, approve);
  assert.notEqual(stored, initial);
  await manage('disconnect', origin, store);
  assert.equal(stored, undefined);
  assert.equal(state.active, false);
  await assert.rejects(manage('--paired', origin, store), /expired/);
});
