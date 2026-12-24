// deno-lint-ignore-file require-await -- Mock asynchronous providers without network calls.
import assert from 'node:assert/strict';
import { createOpenAIJobGPTProvider, handleJobGPTRequest, JOBGPT_MODEL } from './handler.ts';
import type { JobGPTRequest } from './handler.ts';

const payload = { mode: 'why_company', input: 'Built Java services.', companyName: 'Example', resumeText: 'Rust developer', consent: true };
const request = (body: unknown = payload, authorization = 'Bearer test') =>
  new Request('http://localhost/jobgpt-prompt', {
    method: 'POST', headers: { Authorization: authorization, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
const generation = { response: 'Draft answer', systemPrompt: 'System', userPrompt: 'User' };
const deps = { authenticate: async () => true, generate: async (_input: JobGPTRequest) => generation };

//= openspec/changes/integrate-jobgpt-profile/specs/jobgpt-integration/spec.md#requirement-authenticated-server-side-ai
//# The system SHALL generate JobGPT responses through an authenticated Edge Function using server-only provider credentials and explicit consent, with bounded inputs and sanitized errors.
Deno.test('authenticated JobGPT generation uses a bounded and consented server model', async () => {
  const calls: JobGPTRequest[] = [];
  const res = await handleJobGPTRequest(request(), { ...deps, generate: async input => { calls.push(input); return generation; } });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal((await res.json()).model, JOBGPT_MODEL);
  assert.deepEqual(calls, [{ mode: 'why_company', input: payload.input, companyName: 'Example', resumeText: 'Rust developer' }]);
});

Deno.test('rejects missing authentication, consent and invalid modes or oversized input before generation', async () => {
  const blocked = { ...deps, generate: () => { throw Error('must not call provider'); } };
  assert.equal((await handleJobGPTRequest(request(payload, ''), blocked)).status, 401);
  assert.equal((await handleJobGPTRequest(request(), { ...blocked, authenticate: async () => false })).status, 401);
  for (const body of [{ ...payload, consent: false }, { ...payload, mode: 'unknown' }, { ...payload, model: 'other' },
    { ...payload, companyName: '' }, { mode: 'general', input: '', consent: true }]) {
    assert.equal((await handleJobGPTRequest(request(body), blocked)).status, 400);
  }
  assert.equal((await handleJobGPTRequest(request({ ...payload, resumeText: 'a'.repeat(20_001) }), blocked)).status, 413);
  assert.equal((await handleJobGPTRequest(request({ ...payload, extra: 'x'.repeat(300_000) }), blocked)).status, 413);
  assert.equal((await handleJobGPTRequest(new Request('http://localhost'), blocked)).status, 405);
  assert.equal((await handleJobGPTRequest(new Request('http://localhost', { method: 'OPTIONS' }), blocked)).status, 204);
});

Deno.test('preserves all modes and allows a company answer from selected resume alone', async () => {
  for (const body of [{ ...payload, input: '' }, { mode: 'general', input: 'Career question', consent: true }, { mode: 'behavioral', input: 'Tell me about a challenge', consent: true }]) {
    assert.equal((await handleJobGPTRequest(request(body), deps)).status, 200);
  }
});

Deno.test('provider sends selected input as data and uses fixed server configuration', async () => {
  const generate = createOpenAIJobGPTProvider('test-key', async (url, options) => {
    assert.equal(url, 'https://api.openai.com/v1/chat/completions');
    assert.ok(options?.signal);
    const body = JSON.parse(String(options?.body));
    assert.equal(body.model, JOBGPT_MODEL);
    assert.equal(body.store, false);
    assert.equal(body.max_completion_tokens, 1200);
    assert.match(body.messages[0].content, /Never invent/);
    assert.deepEqual(JSON.parse(body.messages[1].content), { companyName: 'Example', request: payload.input, profileResume: payload.resumeText });
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: 'A grounded answer.' } }], usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 } });
  });
  const response = await handleJobGPTRequest(request(), { ...deps, generate });
  const result = await response.json();
  assert.equal(result.response, 'A grounded answer.');
  assert.deepEqual(result.usage, { promptTokens: 20, completionTokens: 10, totalTokens: 30 });
});

//= openspec/changes/connect-resume-opportunities/specs/resume-opportunities/spec.md#requirement-jobgpt-handoff
//# JobGPT SHALL accept the selected opportunity and saved version by ID and require consent before sending their text.
Deno.test('job evidence is bounded and separated from the candidate and instructions', async () => {
  const job = { jobTitle: 'Data', employer: 'Example', jobDescription: 'SQL' };
  const generate = createOpenAIJobGPTProvider('test-key', async (_url, options) => {
    const body = JSON.parse(String(options?.body));
    assert.deepEqual(JSON.parse(body.messages[1].content).job, { title: 'Data', employer: 'Example', description: 'SQL' });
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: 'Answer' } }] });
  });
  assert.equal((await handleJobGPTRequest(request({ ...payload, ...job }), { ...deps, generate })).status, 200);
  assert.equal((await handleJobGPTRequest(request({ ...payload, ...job, jobDescription: 'x'.repeat(20001) }), deps)).status, 413);
});

Deno.test('provider failure and invalid results are sanitized without retries', async () => {
  for (const [fetcher, expected] of [
    [async () => new Response('private provider info', { status: 429 }), 429],
    [async () => new Response('private provider info', { status: 401 }), 503],
    [async () => Response.json({ choices: [{ finish_reason: 'length', message: { content: 'private provider info' } }] }), 502],
  ] as const) {
    const result = await handleJobGPTRequest(request(), { ...deps, generate: createOpenAIJobGPTProvider('test-key', fetcher) });
    assert.equal(result.status, expected);
    assert.doesNotMatch(await result.text(), /private provider info/);
  }
  const result = await handleJobGPTRequest(request(), { ...deps, generate: createOpenAIJobGPTProvider(undefined) });
  assert.equal(result.status, 503);
});
