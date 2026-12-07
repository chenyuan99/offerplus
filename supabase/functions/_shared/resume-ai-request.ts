import { corsHeaders } from './cors.ts';

export const MAX_TEXT_LENGTH = 20_000;
const MAX_BODY_BYTES = 256 * 1024;
const PROVIDER_TIMEOUT_MS = 15_000;

export class ResumeAIError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export const resumeAIHeaders = {
  ...corsHeaders,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...resumeAIHeaders, 'Content-Type': 'application/json' },
  });
}

export async function readBody(req: Request): Promise<unknown> {
  if (Number(req.headers.get('content-length')) > MAX_BODY_BYTES) {
    throw new ResumeAIError(413, 'Request body is too large.');
  }
  const reader = req.body?.getReader();
  if (!reader) throw new ResumeAIError(400, 'Request body must be valid JSON.');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let length = 0;
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new ResumeAIError(413, 'Request body is too large.');
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch (error) {
    if (error instanceof ResumeAIError) throw error;
    throw new ResumeAIError(400, 'Request body must be valid JSON.');
  } finally {
    reader.releaseLock();
  }
}

function validateText(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new ResumeAIError(400, `${label} is required.`);
  }
  if (value.length > MAX_TEXT_LENGTH) {
    throw new ResumeAIError(413, `${label} must not exceed ${MAX_TEXT_LENGTH.toLocaleString('en-US')} characters.`);
  }
  return value.trim();
}

export function requestTexts(body: unknown): [string, string] {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ResumeAIError(400, 'Request body must be an object.');
  }
  const { resumeText, jobDescription, consent } = body as Record<string, unknown>;
  if (consent !== true) {
    throw new ResumeAIError(400, 'Explicit consent to send both texts to the AI provider is required.');
  }
  return [validateText(resumeText, 'Resume text'), validateText(jobDescription, 'Job description')];
}

export async function isAuthenticated(req: Request, authenticate: (authorization: string) => Promise<boolean>): Promise<boolean> {
  const authorization = req.headers.get('Authorization');
  if (!authorization || !/^Bearer \S+$/i.test(authorization)) return false;
  try {
    return await authenticate(authorization);
  } catch {
    return false;
  }
}


export async function requestOpenAI(
  apiKey: string | undefined,
  path: 'embeddings' | 'chat/completions',
  body: unknown,
  feature: string,
  fetcher: typeof fetch,
): Promise<unknown> {
  if (!apiKey?.trim()) throw new ResumeAIError(503, `${feature} has not been configured.`);
  const signal = AbortSignal.timeout(PROVIDER_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetcher(`https://api.openai.com/v1/${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    const timeout = signal.aborted || (error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name));
    throw new ResumeAIError(
      timeout ? 504 : 503,
      timeout ? `${feature} timed out. Please retry.` : `${feature} is temporarily unavailable.`,
    );
  }
  if (response.status === 429) throw new ResumeAIError(429, `${feature} is busy. Please retry later.`);
  if (response.status === 400) {
    throw new ResumeAIError(422, 'The AI provider could not process these texts. Try a shorter resume or job description.');
  }
  if (!response.ok) throw new ResumeAIError(503, `${feature} is temporarily unavailable.`);
  try {
    return await response.json();
  } catch {
    if (signal.aborted) throw new ResumeAIError(504, `${feature} timed out. Please retry.`);
    throw new ResumeAIError(502, 'The AI provider returned an invalid response.');
  }
}
