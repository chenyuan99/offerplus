import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const helper = fileURLToPath(new URL('../offerplus-keychain', import.meta.url));
const unavailable = 'Unable to use macOS Keychain. Build the helper, unlock Keychain and retry.';
const reconnect = 'Disconnected or expired. Run connect again and restart the assistant.';
const failed = 'Outcome unknown. Check OfferPlus and retry only the identical request with the same ID.';

function keychain(action, origin, input) {
  const result = spawnSync(helper, [action, origin], {
    input,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'ignore'],
    timeout: 30000,
  });
  if (result.status === 2 && action === 'read') return null;
  if (result.status !== 0) throw new LocalError(unavailable);
  return result.stdout;
}

export class LocalError extends Error {}
class NeedsConnection extends LocalError {
  constructor() {
    super(reconnect);
  }
}

export function project(value) {
  const url = new URL(value);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.origin !== value || !(url.protocol === 'https:' || (loopback && url.protocol === 'http:')))
    throw new LocalError('Use the exact project origin from the OfferPlus guide.');
  return url.origin;
}

export function api(origin, credential) {
  if (!/^mcp_[0-9a-f]{64}$/.test(credential)) throw new NeedsConnection();
  return async (operation, args = {}) => {
    let response;
    try {
      response = await fetch(origin + '/functions/v1/agent-api/mcp/' + operation, {
        method: 'POST',
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
        headers: { Authorization: 'Bearer ' + credential, 'Content-Type': 'application/json' },
        body: JSON.stringify(args),
      });
      if (response.ok) {
        const text = await response.text();
        if (text.includes(credential)) throw new Error('Unsafe response');
        return JSON.parse(text);
      }
    } catch {
      throw new LocalError(failed);
    }
    if (response.status === 401) throw new NeedsConnection();
    if (response.status === 403) throw new LocalError('Permission unavailable. Check the connection in Profile.');
    if (response.status === 400 || response.status === 404)
      throw new LocalError('Check the input, account and record in OfferPlus.');
    throw new LocalError(failed);
  };
}

export async function manage(command, origin, store = keychain, ask = promptId) {
  if (!['connect', 'disconnect', '--paired'].includes(command))
    throw new LocalError('Use connect, --paired or disconnect.');
  const current = store('read', origin);
  if (command === '--paired') return api(origin, current);
  if (command === 'disconnect') return disconnect(origin, current, store);
  if (current) {
    try {
      await api(origin, current)('status');
      throw new LocalError('Disconnect the existing connection before choosing a new account.');
    } catch (error) {
      if (!(error instanceof NeedsConnection)) throw error;
      store('remove', origin);
    }
  }
  return pair(origin, store, ask);
}

async function disconnect(origin, current, store) {
  if (current) {
    try {
      await api(origin, current)('disconnect');
    } catch (error) {
      if (!(error instanceof NeedsConnection)) throw error;
    }
    store('remove', origin);
  }
  console.error('Local connection cleared. Verify disconnection in Profile.');
}

async function pair(origin, store, ask) {
  const credential = 'mcp_' + randomBytes(32).toString('hex');
  const fingerprint = createHash('sha256').update(credential).digest('hex');
  const started = Date.now();
  const id = await ask(fingerprint);
  if (!id || Date.now() - started > 300000 || !/^[a-f0-9-]{36}$/.test(id))
    throw new LocalError('Cancelled or expired. Disconnect any pending approval in Profile.');
  const request = api(origin, credential);
  const grant = await request('activate', { id });
  if (grant.id !== id) throw new LocalError('Connection mismatch. Disconnect it in Profile.');
  try {
    store('add', origin, credential);
  } catch {
    await request('disconnect').catch(() => {});
    throw new LocalError(unavailable + ' Disconnect any remaining approval in Profile.');
  }
  console.error('Connected. Check the account and expiry in Profile before starting your assistant.');
}

async function promptId(fingerprint) {
  if (!process.stdin.isTTY || !process.stderr.isTTY) throw new LocalError('Run connect in an interactive terminal.');
  const terminal = createInterface({ input: process.stdin, output: process.stderr });
  try {
    console.error('On the OfferPlus MCP page, verify the account and enter this public fingerprint:');
    console.error(fingerprint);
    return (
      await terminal.question('Enter the public connection ID within five minutes, or press Return to cancel: ', {
        signal: AbortSignal.timeout(300000),
      })
    ).trim();
  } finally {
    terminal.close();
  }
}
