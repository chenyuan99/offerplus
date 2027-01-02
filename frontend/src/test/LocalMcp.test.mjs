// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { afterEach, expect, it, vi } from 'vitest';
import { api, manage, project } from '../../../mcp/src/connection.js';
import { handle } from '../../../supabase/functions/agent-api/handler.ts';
import { fakePostgrest } from '../../../supabase/functions/_shared/agent/testing/fake_postgrest.ts';

// In-process contract test. Never launch a helper, prompt a user or send a network request.
vi.mock('node:child_process', () => ({ spawnSync: vi.fn() }));
vi.mock('node:readline/promises', () => ({ createInterface: vi.fn() }));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const origin = 'https://synthetic.invalid';
const owner = crypto.randomUUID();
const version = crypto.randomUUID();
const id = crypto.randomUUID();
const approve = { confirm: true, idempotency_key: crypto.randomUUID() };
const job = { company_name: 'Test', job_title: 'Role', status: 'applied', date_applied: '2026-01-01T00:00:00Z' };
const receipt = {
  application_id: 1,
  version_id: version,
  occurred_on: '2026-01-01',
  method: 'Portal',
  requisition: 'ABC',
};

function device() {
  const data = fakePostgrest({
    applications: [{ id: 1, user_id: owner, is_archived: false, deleted_at: null, job_title: 'Role' }],
    resume_versions: [{ id: version, user_id: owner, name: 'Exact', resume_text: 'private' }],
  });
  const state = { scopes: [], active: false, proposals: [], digest: null, saved: null };
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  spawnSync.mockImplementation((_, [action, account], { input, stdio }) => {
    if (account !== origin || stdio.join() !== 'pipe,pipe,ignore') return { status: 1 };
    if (action === 'read') return state.saved ? { status: 0, stdout: state.saved } : { status: 2 };
    if (action === 'add' && !state.locked) state.saved = input;
    else if (action === 'remove') state.saved = null;
    else return { status: 1 };
    return { status: 0 };
  });
  const rest = {
    request(path, options) {
      const body = options?.body;
      if (path === '/rpc/mcp_session') {
        if (body.p_hash !== state.digest) return Response.json(null);
        if (body.p_action === 'activate' && body.p_id === id) state.active = true;
        if (!state.active) return Response.json(null);
        if (body.p_action === 'disconnect') state.active = false;
        return Response.json({ id, user_id: owner, scopes: state.scopes });
      }
      if (path === '/rpc/mcp_propose') {
        state.proposals.push(body);
        return Response.json(state.outcome ?? { state: 'pending' });
      }
      if (path === '/rpc/get_resume_submission' && body.p_owner === owner) return Response.json({ submission: null });
      return data.rest.request(path, options);
    },
  };
  vi.stubGlobal('fetch', (url, options) => handle(new Request(url, options), rest));
  const connect = () =>
    manage('connect', origin, undefined, (digest) => {
      state.digest = digest;
      return id;
    });
  return { state, connect, log, rest };
}

it('rechecks a saved connection on restart, refuses account replacement and clears expired credentials', async () => {
  const { state, connect, log } = device();
  await connect();
  const first = state.saved;
  expect(first).toMatch(/^mcp_[a-f0-9]{64}$/);
  await expect(connect()).rejects.toThrow(/Disconnect the existing/);
  const request = await manage('--paired', origin);
  expect(await request('status')).toEqual({ id, scopes: [] });
  expect(await request('list_applications')).toEqual([{ id: 1, job_title: 'Role' }]);
  expect(await request('get_application', { id: 1 })).toMatchObject({ job_title: 'Role' });
  await expect(request('get_application', { id: 2 })).rejects.toThrow(/Check the input/);
  expect(await request('check_employer_cooldown', { company: 'New' })).toMatchObject({ state: 'untracked' });
  expect(await request('list_resume_versions')).toEqual([{ id: version, name: 'Exact' }]);
  expect(await request('get_resume_submission', { application_id: 1 })).toEqual({ submission: null });
  await expect(request('create_application', { ...job, ...approve })).rejects.toThrow(/Permission/);
  state.active = false;
  await expect(request('status')).rejects.toThrow(/expired/);
  await connect();
  expect(state.saved).not.toBe(first);
  await expect(request('status')).rejects.toThrow(/expired/);
  await manage('disconnect', origin);
  expect(state.active).toBe(false);
  expect(state.saved).toBeNull();
  await expect(manage('--paired', origin)).rejects.toThrow(/expired/);
  expect(JSON.stringify(log.mock.calls)).not.toContain(first);
});

it('revokes after a failed save and never uses another credential on cancellation or denial', async () => {
  const { state, connect } = device();
  state.locked = true;
  await expect(connect()).rejects.toThrow(/Keychain/);
  expect(state.active).toBe(false);
  expect(state.saved).toBeNull();
  await expect(manage('connect', origin, undefined, () => '')).rejects.toThrow(/Cancelled/);
  await expect(manage('connect', origin, undefined, () => id)).rejects.toThrow(/expired/);
  await expect(manage('unknown', origin)).rejects.toThrow(/Use connect/);
  await manage('disconnect', origin);
  expect(() => project('http://example.invalid')).toThrow(/origin/);
  expect(() => project(origin + '/redirect')).toThrow(/origin/);
  expect(project(origin)).toBe(origin);
  expect(project('http://localhost:9000')).toBe('http://localhost:9000');
});

it('requires an interactive terminal and closes the prompt after cancellation', async () => {
  const { state, log } = device();
  const close = vi.fn();
  const question = vi.fn().mockResolvedValue('  ');
  createInterface.mockReturnValue({ question, close });
  const stdin = { isTTY: false };
  vi.stubGlobal(
    'process',
    Object.create(process, {
      stdin: { value: stdin },
      stderr: { value: { isTTY: true } },
    }),
  );
  await expect(manage('connect', origin)).rejects.toThrow(/interactive terminal/);
  expect(createInterface).not.toHaveBeenCalled();
  stdin.isTTY = true;
  await expect(manage('connect', origin)).rejects.toThrow(/Cancelled/);
  expect(close).toHaveBeenCalledOnce();
  expect(question).toHaveBeenCalledOnce();
  expect(state.saved).toBeNull();
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/mcp_[0-9a-f]{64}/);
});

it('retains the local item on an uncertain disconnect and redacts echoed credentials', async () => {
  const { state, connect, log } = device();
  await connect();
  const saved = state.saved;
  vi.stubGlobal('fetch', () => Response.json({ private: saved }));
  await expect(manage('disconnect', origin)).rejects.toThrow(/^Outcome unknown/);
  expect(state.saved).toBe(saved);
  vi.stubGlobal('fetch', () => Response.json(null, { status: 401 }));
  await manage('disconnect', origin);
  expect(state.saved).toBeNull();
  expect(JSON.stringify(log.mock.calls)).not.toContain(saved);
});

it('accepts confirmed scoped proposals only, without dropping unsupported file fields', async () => {
  const { state, connect } = device();
  await connect();
  state.scopes = ['applications', 'snapshots', 'receipts'];
  const request = await manage('--paired', origin);
  const proposals = {
    create_application: job,
    update_application: { application_id: 1, updates: { status: 'oa' } },
    save_resume_version: { name: 'Exact', resume_text: 'Text' },
    record_resume_submission: receipt,
  };
  for (const [operation, payload] of Object.entries(proposals)) {
    const input = { ...payload, confirm: true, idempotency_key: crypto.randomUUID() };
    await expect(request(operation, payload)).rejects.toThrow(/Check the input/);
    expect(await request(operation, input)).toMatchObject({
      state: 'pending',
      idempotency_key: input.idempotency_key,
    });
    expect(state.proposals.at(-1)).toEqual({
      p_connection: id,
      p_key: input.idempotency_key,
      p_operation: operation,
      p_payload: payload,
    });
  }
  state.outcome = { state: 'approved', recorded_event_id: crypto.randomUUID() };
  expect(await request('record_resume_submission', { ...receipt, ...approve })).toMatchObject({
    ...state.outcome,
    provenance: 'text_only',
  });
  for (const [operation, fields] of [
    ['record_resume_submission', { ...receipt, file_name: 'test.pdf' }],
    ['record_resume_submission', { ...receipt, file_base64: 'YWJj' }],
    ['record_resume_submission', { ...receipt, sha256: '0'.repeat(64) }],
    ['save_resume_version', { name: 'Exact', resume_text: ' ' }],
    ['create_application', { ...job, job_link: 'file:///tmp' }],
    ['create_application', { ...job, job_title: ' ' }],
    ['create_application', { company_name: 'Test' }],
    ['update_application', { application_id: 1, updates: { job_title: null } }],
    ['update_application', { application_id: 0, updates: { status: 'oa' } }],
  ])
    await expect(request(operation, { ...fields, ...approve })).rejects.toThrow(/Check the input/);
  expect(state.proposals).toHaveLength(5);
});

it('rejects invalid audience, malformed reads and error details before returning a record', async () => {
  const { state, connect, rest } = device();
  await connect();
  const request = api(origin, state.saved);
  for (const [operation, fields] of [
    ['activate', { id: 1 }],
    ['status', null],
    ['get_application', { id: 1, user_id: owner }],
    ['list_applications', { status: 2 }],
    ['check_employer_cooldown', { company: false }],
  ])
    await expect(request(operation, fields)).rejects.toThrow(/Check the input/);
  await expect(request('unsupported')).rejects.toThrow(/Permission/);
  for (const [route, credential] of [
    ['applications', state.saved],
    ['mcp/status', 'ext_fixture'],
  ]) {
    const response = await handle(
      new Request(origin + '/agent-api/' + route, {
        method: 'POST',
        body: '{}',
        headers: { Authorization: 'Bearer ' + credential },
      }),
      rest,
    );
    expect(response.status).toBe(401);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  }
  rest.request = () => new Response('private', { status: 500 });
  await expect(request('status')).rejects.toThrow(/^Outcome unknown/);
});
