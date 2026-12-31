// @vitest-environment node
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({ auth: { getUser: vi.fn() }, from: vi.fn() }));
const pdf = vi.hoisted(() => vi.fn());
const word = vi.hoisted(() => vi.fn());
vi.mock('jsr:@supabase/supabase-js@2', () => ({ createClient: () => client }));
vi.mock('npm:unpdf@0.12.1', () => ({ getDocumentProxy: bytes => bytes, extractText: pdf }));
vi.mock('npm:mammoth@1.8.0', () => ({ default: { extractRawText: word } }));

const serve = vi.fn();
let profile;
let extract;
const downloaded = vi.fn();
const user = { id: 'reader', email: 'reader@example.test' };
beforeAll(async () => {
  vi.stubGlobal('Deno', { serve, env: { get: () => 'offline' } });
  await import('../../../supabase/functions/profile-markdown/index.ts');
  await import('../../../supabase/functions/process-resume/index.ts');
  [[profile], [extract]] = serve.mock.calls;
  return () => vi.unstubAllGlobals();
});
beforeEach(() => {
  vi.stubGlobal('fetch', downloaded);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  client.auth.getUser.mockResolvedValue({ data: { user } });
  downloaded.mockImplementation(async () => new Response('fixture'));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

function request(filePath = 'https://example.test/sample.pdf') {
  return new Request('https://example.test/function', {
    method: 'POST', headers: { Authorization: 'Bearer fixture' }, body: JSON.stringify({ filePath }),
  });
}

it('handles preflight but forbids unauthenticated account access', async () => {
  for (const handle of [profile, extract]) {
    expect((await handle(new Request('https://example.test', { method: 'OPTIONS' }))).status).toBe(200);
    expect((await handle(new Request('https://example.test'))).status).toBe(401);
    client.auth.getUser.mockResolvedValueOnce({ data: { user: null } });
    expect((await handle(request())).status).toBe(401);
  }
  expect(downloaded).not.toHaveBeenCalled();
  expect(client.from).not.toHaveBeenCalled();
});

it('scopes both markdown queries to the current owner and includes document metadata', async () => {
  const record = { resume_text: 'Analyst', resume_name: 'CV', resume_url: 'https://example.test/cv' };
  const doc = { type: 'cover_letter', name: 'Intro', file_url: 'https://example.test/intro',
    created_at: '2025-02-02', file_size: 2048 };
  const query = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValueOnce({ data: record }).mockResolvedValue({ data: null }),
    order: vi.fn().mockResolvedValueOnce({ data: [doc] }).mockResolvedValue({ data: null }),
  };
  client.from.mockReturnValue(query);
  client.auth.getUser.mockResolvedValueOnce({ data: { user: { ...user, user_metadata: { first_name: 'Jo', last_name: 'Lee' } } } });
  const response = await profile(request());
  expect(response.headers.get('content-type')).toContain('text/markdown');
  expect(query.eq.mock.calls).toEqual([['id', user.id], ['user_id', user.id]]);
  const output = await response.text();
  expect(output).toContain('# Profile: Jo Lee');
  expect(output).toContain('Analyst');
  expect(output).toContain('**Cover Letter**: [Intro](https://example.test/intro) (2 KB, 2025-02-02)');
  const empty = await (await profile(request())).text();
  expect(empty).toContain(user.email);
  expect(empty).toContain('No resume uploaded');
  expect(empty).toContain('No additional documents');
  client.auth.getUser.mockRejectedValueOnce(new Error('private failure'));
  const failure = await profile(request());
  expect(failure.status).toBe(500);
  expect(await failure.text()).not.toContain('private failure');
});

it('rejects missing, oversized or unreadable originals before writing', async () => {
  expect((await extract(request(null))).status).toBe(400);
  downloaded.mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(new Response(null, { headers: { 'content-length': '6000000' } }))
    .mockResolvedValueOnce(new Response(new Uint8Array(5242881)));
  for (let i = 0; i < 3; i++) expect((await extract(request())).status).toBe(400);
  expect(pdf).not.toHaveBeenCalled();
  pdf.mockResolvedValueOnce({ text: '  ' });
  expect((await extract(request())).status).toBe(422);
  expect((await extract(request('https://example.test/other.exe'))).status).toBe(422);
  expect(client.from).not.toHaveBeenCalled();
});

it('limits extracted text and retries a failed save against the authenticated profile only', async () => {
  const query = { update: vi.fn().mockReturnThis(), eq: vi.fn()
    .mockResolvedValueOnce({ error: new Error('offline') }).mockResolvedValue({}) };
  client.from.mockReturnValue(query);
  pdf.mockResolvedValue({ text: 'a'.repeat(20001) });
  expect((await extract(request())).status).toBe(500);
  const result = await extract(request('https://example.test/file.PDF?download=1'));
  expect(await result.json()).toMatchObject({ success: true, textLength: 20000, truncated: true });
  expect(query.update.mock.lastCall[0].resume_text).toHaveLength(20000);
  expect(query.eq).toHaveBeenCalledWith('id', user.id);
  word.mockResolvedValue({ value: '  Developer  ' });
  const doc = await extract(request('https://example.test/cv.docx'));
  expect(await doc.json()).toMatchObject({ text: 'Developer', truncated: false });
});

it('blocks legacy and damaged originals, then accepts a replacement without changing the account', async () => {
  const legacy = await extract(request('https://example.test/resume.doc'));
  expect(legacy.status).toBe(422);
  expect((await legacy.json()).error).toContain('PDF or DOCX');
  downloaded.mockRejectedValueOnce(new Error('download offline'));
  const failed = await extract(request());
  expect(failed.status).toBe(500);
  expect((await failed.json()).success).toBe(false);
  pdf.mockRejectedValueOnce('damaged');
  const damaged = await extract(request());
  expect(damaged.status).toBe(422);
  expect((await damaged.json()).error).toBe('Failed to extract resume text');
  expect(client.from).not.toHaveBeenCalled();
  const query = { update: vi.fn().mockReturnThis(), eq: vi.fn().mockResolvedValue({}) };
  client.from.mockReturnValue(query);
  pdf.mockResolvedValueOnce({ text: '  Replacement  ' });
  expect(await (await extract(request())).json()).toMatchObject({ success: true, text: 'Replacement' });
  expect(query.eq.mock.calls).toEqual([['id', user.id]]);
});
