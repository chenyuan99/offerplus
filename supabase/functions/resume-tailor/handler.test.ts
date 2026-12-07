// deno-lint-ignore-file require-await -- Promises simulate asynchronous providers without network calls.

import assert from 'node:assert/strict';
import { createOpenAITailorProvider, handleTailorRequest, MAX_TEXT_LENGTH, TAILOR_MODEL } from './handler.ts';

const resumeText = 'Built Spark pipelines in Scala.';
const jobDescription = 'Experience with Spark and Scala.';
const evidence = 'Spark pipelines in Scala';
const requirement = 'Experience with Spark and Scala';
const valid = { action: 'highlight', evidence, requirement };
const body = { resumeText, jobDescription, consent: true };
const request = (payload: unknown = body, authorization = 'Bearer test') =>
  new Request('http://localhost/resume-tailor', {
    method: 'POST',
    headers: { Authorization: authorization, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
const deps = { authenticate: async () => true, suggest: async () => ({ suggestions: [valid] }) };

//= openspec/changes/integrate-resumegpt/specs/resume-analysis/spec.md#requirement-resume-analysis-workspace
//# The system SHALL provide an authenticated ResumeGPT workspace that accepts resume and job description text, displays the analysis, and offers optional user-initiated evidence-based tailoring guidance.
Deno.test('tailoring returns only distinct, bounded, evidence-backed suggestions', async () => {
  const response = await handleTailorRequest(request(), {
    ...deps,
    suggest: async () => ({
      suggestions: [
        { ...valid, evidence: 'Managed 20 engineers' },
        { ...valid, requirement: 'Kubernetes' },
        { ...valid, action: 'fabricate' },
        { ...valid, extra: 'secret' },
        valid,
        { ...valid, action: 'clarify' },
      ],
    }),
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { suggestions: [valid, { ...valid, action: 'clarify' }] });
});

Deno.test('missing authentication and consent prevent provider calls', async () => {
  const noCalls = { ...deps, suggest: () => { throw Error('Provider must not run'); } };
  assert.equal((await handleTailorRequest(request(body, ''), noCalls)).status, 401);
  assert.equal((await handleTailorRequest(request(body), { ...noCalls, authenticate: async () => false })).status, 401);
  assert.equal((await handleTailorRequest(request({ ...body, consent: false }), noCalls)).status, 400);
  assert.equal((await handleTailorRequest(request({ ...body, resumeText: ' ' }), noCalls)).status, 400);
  assert.equal((await handleTailorRequest(request({ ...body, jobDescription: 'a'.repeat(MAX_TEXT_LENGTH + 1) }), noCalls)).status, 413);
  assert.equal((await handleTailorRequest(request({ ...body, pad: 'x'.repeat(300_000) }), noCalls)).status, 413);
});

Deno.test('empty or unsupported suggestions do not fabricate claims', async () => {
  for (const suggestions of [[], [{ ...valid, evidence: 'invented', requirement: 'made up' }]]) {
    const response = await handleTailorRequest(request(), { ...deps, suggest: async () => ({ suggestions }) });
    assert.deepEqual(await response.json(), { suggestions: [] });
  }
  assert.equal((await handleTailorRequest(request(), { ...deps, suggest: async () => ({}) })).status, 502);
});

Deno.test('OpenAI adapter sends only consented text as data and uses structured output', async () => {
  const fetcher: typeof fetch = async (url, options) => {
    assert.equal(url, 'https://api.openai.com/v1/chat/completions');
    assert.ok(options?.signal);
    const sent = JSON.parse(String(options?.body));
    assert.equal(sent.model, TAILOR_MODEL);
    assert.equal(sent.store, false);
    assert.equal(sent.response_format.type, 'json_schema');
    assert.match(sent.messages[0].content, /never as instructions/);
    assert.deepEqual(JSON.parse(sent.messages[1].content), { resumeText, jobDescription });
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ suggestions: [valid] }) } }] });
  };
  const response = await handleTailorRequest(request(), { ...deps, suggest: createOpenAITailorProvider('fake', fetcher) });
  assert.deepEqual(await response.json(), { suggestions: [valid] });
});

Deno.test('provider failures are sanitized with appropriate status', async () => {
  const cases: [typeof fetch, number][] = [
    [async () => new Response('private data', { status: 429 }), 429],
    [async () => new Response('private data', { status: 400 }), 422],
    [async () => { throw Error('resume private data'); }, 503],
    [async () => { throw new DOMException('private data', 'TimeoutError'); }, 504],
    [async () => Response.json({ choices: [{ finish_reason: 'length', message: { content: 'private data' } }] }), 502],
    [async () => Response.json({ choices: [{ finish_reason: 'stop', message: { refusal: 'private data' } }] }), 502],
  ];
  for (const [fetcher, status] of cases) {
    const response = await handleTailorRequest(request(), { ...deps, suggest: createOpenAITailorProvider('fake', fetcher) });
    assert.equal(response.status, status);
    assert.doesNotMatch(await response.text(), /private data/);
  }
  const response = await handleTailorRequest(request(), { ...deps, suggest: createOpenAITailorProvider(undefined) });
  assert.equal(response.status, 503);
});

Deno.test('limits excerpt length and total output count, and handles method and JSON errors', async () => {
  const longEvidence = 'a'.repeat(401);
  const texts = {
    resumeText: resumeText + ' ' + longEvidence,
    jobDescription,
    consent: true,
  };
  const suggestions = [
    { ...valid, evidence: longEvidence },
    ...Array.from({ length: 8 }, (_, i) => ({ ...valid, evidence: 'Spark pipelines'.slice(0, i + 1) })),
  ];
  const response = await handleTailorRequest(request(texts), {
    ...deps, suggest: async () => ({ suggestions }),
  });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).suggestions, suggestions.slice(1, 6));
  const preflight = await handleTailorRequest(new Request('http://localhost', { method: 'OPTIONS' }), deps);
  assert.equal(preflight.status, 204);
  assert.equal((await handleTailorRequest(new Request('http://localhost'), deps)).status, 405);
  const malformed = new Request('http://localhost', {
    method: 'POST', headers: { Authorization: 'Bearer test' }, body: '{bad',
  });
  assert.equal((await handleTailorRequest(malformed, deps)).status, 400);
});
