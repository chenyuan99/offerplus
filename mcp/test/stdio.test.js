import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

test('the SDK starts the MCP process and discovers tools over stdio', { timeout: 15000 }, async (t) => {
  const client = new Client({ name: 'offerplus-smoke', version: '1.0.0' });
  t.after(() => client.close());
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../src/index.js', import.meta.url))],
    // Tool discovery needs configuration but never queries Supabase.
    env: {
      SUPABASE_URL: 'https://example.invalid',
      SUPABASE_PUBLISHABLE_KEY: 'fixture',
      OFFERSPLUS_ACCESS_TOKEN: 'fixture',
    },
  });
  await client.connect(transport);
  const { tools } = await client.listTools();
  assert.ok(tools.some((tool) => tool.name === 'list_applications'));
});

//= openspec/changes/connect-local-mcp/specs/mcp-server/spec.md#requirement-local-stdio-transport-and-configuration
//# Legacy stdio SHALL require a project URL (HTTPS or loopback HTTP), publishable key and access token and keep diagnostics off stdout without opening a listener.
//= openspec/changes/connect-local-mcp/specs/mcp-server/spec.md#requirement-acting-as-the-signed-in-user
//# Legacy tools SHALL validate the session with Supabase Auth on each call and use the same user token under RLS without service credentials, password storage or refresh.
//= openspec/changes/connect-local-mcp/specs/mcp-server/spec.md#requirement-application-tools
//# Legacy stdio SHALL preserve its five closed-world application tools with read hints on list and get and a destructive hint on delete.
//= openspec/changes/connect-local-mcp/specs/local-mcp-connection/spec.md#requirement-session-rpcs
//# Legacy stdio SHALL forward authenticated eligibility and receipt RPCs without changing session configuration.
test('entry point forwards authenticated RPCs and keeps legacy application tools', async (t) => {
  function offline() {
    globalThis.fetch = async (input, init) => {
      const url = new URL(input);
      if (new Headers(init.headers).get('authorization') !== 'Bearer fixture') throw Error('missing session');
      if (url.pathname === '/auth/v1/user') return Response.json({ id: 'owner' });
      if (url.pathname === '/rest/v1/employer_cooldowns') return Response.json([]);
      const args = JSON.parse(init.body);
      if (url.pathname === '/rest/v1/rpc/cooldown_needs_review' && args.owner_id === 'owner')
        return Response.json(args.company === 'Alias');
      if (args.p_owner !== 'owner' || args.p_application !== 1) throw Error('bad owner');
      return Response.json({ rpc: url.pathname, confirmed: args.p_confirm });
    };
  }
  const client = new Client({ name: 'test', version: '1' });
  t.after(() => client.close());
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [
        '--import',
        'data:text/javascript,' + encodeURIComponent('(' + offline + ')()'),
        fileURLToPath(new URL('../src/index.js', import.meta.url)),
      ],
      env: {
        SUPABASE_URL: 'https://example.invalid',
        SUPABASE_PUBLISHABLE_KEY: 'fixture',
        OFFERSPLUS_ACCESS_TOKEN: 'fixture',
      },
    }),
  );
  const { tools } = await client.listTools();
  for (const name of [
    'list_applications',
    'get_application',
    'create_application',
    'update_application',
    'delete_application',
  ]) {
    const { annotations } = tools.find((tool) => tool.name === name);
    assert.equal(annotations.openWorldHint, false);
    assert.equal(annotations.destructiveHint, name === 'delete_application');
    assert.equal(annotations.readOnlyHint, /^(list|get)/.test(name));
  }
  async function call(name, args) {
    const r = await client.callTool({ name, arguments: args });
    assert.ok(!r.isError, r.content[0].text);
    return JSON.parse(r.content[0].text);
  }
  assert.equal((await call('check_employer_cooldown', { company: 'New' })).state, 'untracked');
  assert.equal((await call('check_employer_cooldown', { company: 'Alias' })).blocked, true);
  assert.equal((await call('get_resume_submission', { application_id: 1 })).rpc, '/rest/v1/rpc/get_resume_submission');
  assert.deepEqual(
    await call('record_resume_submission', {
      application_id: 1,
      confirm: true,
      version_id: crypto.randomUUID(),
      idempotency_key: crypto.randomUUID(),
      method: 'Portal',
      requisition: 'R1',
      occurred_on: '2025-01-01',
    }),
    { rpc: '/rest/v1/rpc/record_resume_submission', confirmed: true },
  );
});
