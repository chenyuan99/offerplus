import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

test('the SDK starts the MCP process and discovers tools over stdio', { timeout: 15000 }, async t => {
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
  assert.ok(tools.some(tool => tool.name === 'list_applications'));
});
