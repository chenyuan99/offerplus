import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { accountChanged, callbackStorage, generation, mailRecord } from '../lib/signInAttempt';
import { completeMail, requestMail } from '../services/mailAuth';

const shared = vi.hoisted(() => ({ getSession: vi.fn(), setSession: vi.fn() }));
vi.mock('../lib/supabase', () => ({ supabase: { auth: shared } }));

const owner = { id: 'synthetic' };
const controller = new AbortController();
let issued: URL;
let requests: string[];
let onRequest: (step: string) => void;
let verified = owner;

beforeEach(() => {
  requests = [];
  verified = owner;
  onRequest = () => {};
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'offline-fixture');
  vi.stubGlobal('navigator', { ...navigator, locks: {
    request: async (_name: string, work: () => unknown) => work(),
  } });
  shared.getSession.mockResolvedValue({ data: { session: null } });
  shared.setSession.mockImplementation(async session => {
    onRequest('commit');
    await callbackStorage.setItem('test-session', JSON.stringify({ user: owner }));
    return { data: { session } };
  });
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    const url = new URL(input);
    const step = init.method === 'PUT' ? 'update' : url.pathname.split('/').pop()!;
    requests.push(step);
    onRequest(step);
    if (url.searchParams.has('redirect_to')) {
      issued = new URL(url.searchParams.get('redirect_to')!);
      issued.searchParams.set('code', crypto.randomUUID());
      return Response.json(owner);
    }
    if (step === 'token') return Response.json({
      user: owner, access_token: crypto.randomUUID(), refresh_token: crypto.randomUUID(), expires_in: 3600,
    });
    return Response.json(verified);
  });
});

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

const finish = (url = issued) => completeMail(url, controller.signal);
async function send(kind: 'login' | 'signup' | 'recovery') {
  const result = await requestMail(kind, 'fixture@example.invalid', undefined, crypto.randomUUID());
  expect(result.error).toBeNull();
  const record = JSON.parse(localStorage.getItem(mailRecord(generation()!))!);
  expect(Object.keys(record).sort()).toEqual(['expires', 'purpose']);
}

//= openspec/changes/add-apple-web-sign-in/specs/apple-web/spec.md#requirement-current-mail-return
//# Only a verified, unexpired email sign-in or confirmation for the latest browser attempt SHALL publish a session, once, including in a new tab.
it.each(['login', 'signup'] as const)('claims one %s exchange across concurrent tabs', async kind => {
  await send(kind);
  const results = await Promise.allSettled([finish(), finish()]);
  expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
  expect(requests.filter(step => step === 'token')).toHaveLength(1);
  expect(shared.setSession).toHaveBeenCalledOnce();
  await expect(finish()).rejects.toThrow();
});

it.each(['token', 'user', 'commit'])('rejects a switch during %s before storage', async pause => {
  await send('login');
  onRequest = step => { if (step === pause) accountChanged(); };
  await expect(finish()).rejects.toThrow();
  expect(localStorage.getItem('test-session')).toBeNull();
});

it('rejects ambiguous, expired, mismatched and legacy links without consuming a fresh request', async () => {
  await send('signup');
  const first = issued;
  await send('login');
  for (const url of [first, new URL(issued + '&code=duplicate'), new URL(issued + '#fragment'),
    new URL('/auth/callback#access_token=example&refresh_token=example', location.origin),
    new URL('/auth/update-password' + issued.search, location.origin)]) {
    await expect(finish(url)).rejects.toThrow();
  }
  const key = mailRecord(generation()!);
  expect(localStorage.getItem(key)).toBeTruthy();
  localStorage.setItem(key, JSON.stringify({ purpose: 'login', expires: Date.now() - 1 }));
  await expect(finish()).rejects.toThrow();
  expect(requests).not.toContain('token');
  expect(shared.setSession).not.toHaveBeenCalled();
});

it('fails closed when the verified owner differs from the exchange', async () => {
  await send('signup');
  verified = { id: 'other' };
  await expect(finish()).rejects.toThrow();
  expect(shared.setSession).not.toHaveBeenCalled();
});

//= openspec/changes/add-apple-web-sign-in/specs/apple-web/spec.md#requirement-isolated-password-recovery
//# Only a current verified recovery link SHALL allow an explicit password update for its verified owner without publishing a shared session.
it.each(['success', 'cancel', 'switch', 'ordinary'])('limits recovery to its original owner on %s', async action => {
  await send('recovery');
  const form = await finish();
  if (form === 'signed-in') throw new Error('Published recovery session');
  expect(requests).not.toContain('update');
  if (action === 'cancel') form.close();
  if (action === 'switch') accountChanged();
  if (action === 'ordinary') shared.getSession.mockResolvedValue({ data: { session: { user: owner } } });
  expect(await form.update(crypto.randomUUID())).toBe(action === 'success' ? 'done' : 'expired');
  expect(await form.update(crypto.randomUUID())).toBe('expired');
  expect(requests.filter(step => step === 'update')).toHaveLength(action === 'success' ? 1 : 0);
  expect(shared.setSession).not.toHaveBeenCalled();
  await expect(finish()).rejects.toThrow();
  form.close();
});
