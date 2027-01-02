import { createClient } from '@supabase/supabase-js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './server.js';
import { manage, project, LocalError } from './connection.js';
import { pairedServer } from './paired.js';

//= openspec/changes/connect-local-mcp/specs/mcp-server/spec.md#requirement-local-stdio-transport-and-configuration
//# Legacy stdio SHALL require a project URL (HTTPS or loopback HTTP), publishable key and access token and keep diagnostics off stdout without opening a listener.
//= openspec/changes/connect-local-mcp/specs/mcp-server/spec.md#requirement-acting-as-the-signed-in-user
//# Legacy tools SHALL validate the session with Supabase Auth on each call and use the same user token under RLS without service credentials, password storage or refresh.
//= openspec/changes/connect-local-mcp/specs/mcp-server/spec.md#requirement-application-tools
//# Legacy stdio SHALL preserve its five closed-world application tools with read hints on list and get and a destructive hint on delete.
//= openspec/changes/connect-local-mcp/specs/local-mcp-connection/spec.md#requirement-session-rpcs
//# Legacy stdio SHALL forward authenticated eligibility and receipt RPCs without changing session configuration.
async function main() {
  const [, , command, origin] = process.argv;
  if (command !== undefined) {
    const request = await manage(command, project(origin));
    if (request) {
      const grant = await request('status');
      await pairedServer(grant.scopes, request).connect(new StdioServerTransport());
    }
    return;
  }
  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, OFFERSPLUS_ACCESS_TOKEN } = process.env;
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !OFFERSPLUS_ACCESS_TOKEN) {
    throw new LocalError('Set SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, and OFFERSPLUS_ACCESS_TOKEN.');
  }
  const url = new URL(SUPABASE_URL);
  if (
    url.protocol !== 'https:' &&
    !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  ) {
    throw new LocalError('SUPABASE_URL must use HTTPS (HTTP allowed only for localhost).');
  }
  const client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    global: { headers: { Authorization: `Bearer ${OFFERSPLUS_ACCESS_TOKEN}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  // Validate the supplied JWT with Supabase Auth on every tool invocation.
  const authenticatedClient = {
    auth: { getUser: () => client.auth.getUser(OFFERSPLUS_ACCESS_TOKEN) },
    from: client.from.bind(client),
    rpc: client.rpc.bind(client),
  };
  await createServer(authenticatedClient).connect(new StdioServerTransport());
}

try {
  await main();
} catch (error) {
  console.error(
    error instanceof LocalError
      ? error.message
      : 'Cannot start MCP. Check the project URL, mode and setup in the OfferPlus guide.',
  );
  process.exitCode = 1;
}
