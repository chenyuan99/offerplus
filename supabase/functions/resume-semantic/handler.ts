import {
  isAuthenticated, json, readBody, requestOpenAI, requestTexts, ResumeAIError, resumeAIHeaders,
} from '../_shared/resume-ai-request.ts';
export { MAX_TEXT_LENGTH } from '../_shared/resume-ai-request.ts';

import { cosineEmbeddingSimilarity } from '../_shared/resume-match.ts';

export const EMBEDDING_MODEL = 'text-embedding-3-small';

export type EmbeddingProvider = (texts: [string, string]) => Promise<[number[], number[]]>;

export interface SemanticDependencies {
  authenticate: (authorization: string) => Promise<boolean>;
  embed: EmbeddingProvider;
}

//= openspec/changes/integrate-resumegpt/specs/resume-analysis/spec.md#requirement-semantic-similarity
//# The system SHALL support optional embedding-based similarity separately from lexical similarity and SHALL reject incompatible or invalid vectors.
export async function handleSemanticRequest(req: Request, deps: SemanticDependencies): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: resumeAIHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  if (!(await isAuthenticated(req, deps.authenticate))) return json({ error: 'Not authenticated.' }, 401);

  try {
    const texts = requestTexts(await readBody(req));
    const [resumeVector, jobVector] = await deps.embed(texts);
    let score: number;
    try {
      score = cosineEmbeddingSimilarity(resumeVector, jobVector);
    } catch {
      throw new ResumeAIError(502, 'The embedding provider returned incompatible or invalid vectors.');
    }
    if (!Number.isFinite(score) || score < -1 || score > 1) {
      throw new ResumeAIError(502, 'The embedding provider returned incompatible or invalid vectors.');
    }
    return json({ score, model: EMBEDDING_MODEL });
  } catch (error) {
    if (error instanceof ResumeAIError) return json({ error: error.message }, error.status);
    return json({ error: 'Semantic analysis is temporarily unavailable.' }, 503);
  }
}

function decodeVectors(body: unknown): [number[], number[]] {
  if (!body || typeof body !== 'object') {
    throw new ResumeAIError(502, 'The embedding provider returned an invalid response.');
  }
  const { model, data } = body as Record<string, unknown>;
  if (model !== EMBEDDING_MODEL || !Array.isArray(data) || data.length !== 2) {
    throw new ResumeAIError(502, 'The embedding provider returned an invalid response.');
  }
  const vectors = [
    data.find((item) => item?.index === 0)?.embedding,
    data.find((item) => item?.index === 1)?.embedding,
  ];
  if (
    !vectors.every((vector) => Array.isArray(vector) && vector.every((value: unknown) => typeof value === 'number'))
  ) {
    throw new ResumeAIError(502, 'The embedding provider returned invalid vectors.');
  }
  return vectors as [number[], number[]];
}

export function createOpenAIProvider(apiKey: string | undefined, fetcher: typeof fetch = fetch): EmbeddingProvider {
  return async (texts) => decodeVectors(await requestOpenAI(
    apiKey,
    'embeddings',
    { model: EMBEDDING_MODEL, input: texts, encoding_format: 'float' },
    'Semantic analysis',
    fetcher,
  ));
}
