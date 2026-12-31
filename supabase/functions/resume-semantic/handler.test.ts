import assert from 'node:assert/strict';
import {
  createOpenAIProvider,
  EMBEDDING_MODEL,
  handleSemanticRequest,
  MAX_TEXT_LENGTH,
  type SemanticDependencies,
} from './handler.ts';

const requestBody = { resumeText: 'Synthetic TypeScript engineer', jobDescription: 'Example developer', consent: true };
const request = (body: unknown = requestBody, token: string | null = 'Bearer example-token') =>
  new Request('https://example.invalid/resume-semantic', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: token } : {}) },
    body: JSON.stringify(body),
  });

function dependencies(): SemanticDependencies {
  return {
    authenticate: () => Promise.resolve(true),
    embed: () => Promise.resolve([[1, 0], [1, 0]]),
  };
}

//= openspec/changes/integrate-resumegpt/specs/resume-analysis/spec.md#requirement-semantic-similarity
//# The system SHALL support optional embedding-based similarity separately from lexical similarity and SHALL reject incompatible or invalid vectors.
Deno.test('semantic cosine is separate from lexical score and returns no raw vectors', async () => {
  const deps = dependencies();
  let sent: string[] = [];
  deps.embed = (texts) => {
    sent = texts;
    return Promise.resolve([[1, 0], [-1, 0]]);
  };
  const response = await handleSemanticRequest(request(), deps);
  assert.deepEqual(response.status, 200);
  assert.deepEqual(sent, [requestBody.resumeText, requestBody.jobDescription]);
  assert.deepEqual(await response.json(), { score: -1, model: EMBEDDING_MODEL });
  assert.deepEqual(response.headers.get('cache-control'), 'no-store');
});

Deno.test('requires auth and explicit consent before requesting embeddings', async () => {
  const deps = dependencies();
  let providerCalls = 0;
  deps.embed = () => {
    providerCalls++;
    return Promise.resolve([[1], [1]]);
  };
  assert.deepEqual((await handleSemanticRequest(request(requestBody, null), deps)).status, 401);
  assert.deepEqual((await handleSemanticRequest(request({ ...requestBody, consent: false }), deps)).status, 400);
  deps.authenticate = () => Promise.resolve(false);
  assert.deepEqual((await handleSemanticRequest(request(), deps)).status, 401);
  assert.deepEqual(providerCalls, 0);
});

Deno.test('rejects blank text, oversized text and invalid JSON', async () => {
  const deps = dependencies();
  let providerCalls = 0;
  deps.embed = () => {
    providerCalls++;
    return Promise.resolve([[1], [1]]);
  };
  assert.deepEqual((await handleSemanticRequest(request({ ...requestBody, jobDescription: '  ' }), deps)).status, 400);
  assert.deepEqual(
    (await handleSemanticRequest(request({ ...requestBody, resumeText: 'a'.repeat(MAX_TEXT_LENGTH + 1) }), deps))
      .status,
    413,
  );
  assert.deepEqual(
    (await handleSemanticRequest(request({ ...requestBody, ignored: 'x'.repeat(300_000) }), deps)).status,
    413,
  );
  const malformed = new Request('https://example.invalid/resume-semantic', {
    method: 'POST',
    headers: { Authorization: 'Bearer fake' },
    body: '{',
  });
  assert.deepEqual((await handleSemanticRequest(malformed, deps)).status, 400);
  assert.deepEqual(providerCalls, 0);
});

Deno.test('accepts chunked JSON and releases the request stream', async () => {
  const text = 'Résumé engineer';
  const bytes = new TextEncoder().encode(JSON.stringify({ ...requestBody, resumeText: text }));
  const split = bytes.indexOf(0xc3) + 1;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes.slice(0, split));
      controller.enqueue(bytes.slice(split));
      controller.close();
    },
  });
  // Node requires half duplex for streamed requests.
  const init = {
    duplex: 'half' as const,
    method: 'POST',
    headers: { Authorization: 'Bearer fake' },
    body,
  };
  const req = new Request('https://example.invalid/resume-semantic', init);
  const deps = dependencies();
  deps.embed = (texts) => {
    assert.equal(texts[0], text);
    return Promise.resolve([[1, 0], [1, 0]]);
  };
  assert.equal((await handleSemanticRequest(req, deps)).status, 200);
  assert.equal(req.body?.locked, false);
});

Deno.test('rejects empty, zero, mismatched or nonfinite vectors', async () => {
  for (const vectors of [[[], [1]], [[0], [1]], [[1, 2], [1]], [[NaN], [1]], [[Infinity], [1]]]) {
    const deps = dependencies();
    deps.embed = () => Promise.resolve(vectors as [number[], number[]]);
    assert.deepEqual((await handleSemanticRequest(request(), deps)).status, 502);
  }
});

Deno.test('OpenAI provider batches both texts using a fixed model, validates indices, and does not echo upstream errors', async () => {
  const deps = dependencies();
  deps.embed = createOpenAIProvider('fake-key', (_url, options) => {
    assert.deepEqual(JSON.parse(String(options?.body)), {
      model: EMBEDDING_MODEL,
      input: [requestBody.resumeText, requestBody.jobDescription],
      encoding_format: 'float',
    });
    assert(options?.signal instanceof AbortSignal);
    return Promise.resolve(
      Response.json({
        model: EMBEDDING_MODEL,
        data: [{ index: 1, embedding: [0, 1] }, { index: 0, embedding: [1, 0] }],
      }),
    );
  });
  assert.deepEqual(await (await handleSemanticRequest(request(), deps)).json(), { score: 0, model: EMBEDDING_MODEL });
  deps.embed = createOpenAIProvider(
    'fake-key',
    () =>
      Promise.resolve(
        Response.json({ model: EMBEDDING_MODEL, data: [{ index: 0, embedding: [1] }, { index: 0, embedding: [1] }] }),
      ),
  );
  assert.deepEqual((await handleSemanticRequest(request(), deps)).status, 502);
  deps.embed = createOpenAIProvider(
    'fake-key',
    () => Promise.resolve(Response.json({ error: requestBody.resumeText }, { status: 429 })),
  );
  const failure = await handleSemanticRequest(request(), deps);
  assert.deepEqual(failure.status, 429);
  assert(!(await failure.text()).includes(requestBody.resumeText));
});

Deno.test('missing configuration or timed out provider returns sanitized actionable errors', async () => {
  const deps = dependencies();
  deps.embed = createOpenAIProvider(undefined, () => {
    throw new Error('Should not call provider');
  });
  assert.deepEqual((await handleSemanticRequest(request(), deps)).status, 503);
  deps.embed = createOpenAIProvider(
    'fake-key',
    () => Promise.reject(new DOMException('Sensitive upstream payload', 'TimeoutError')),
  );
  const response = await handleSemanticRequest(request(), deps);
  assert.deepEqual(response.status, 504);
  assert.deepEqual(await response.json(), { error: 'Semantic analysis timed out. Please retry.' });
});
