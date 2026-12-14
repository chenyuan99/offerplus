import { useState } from 'react';
import { OwlfferLoader } from './OwlfferLoader';
import { supabase } from '../lib/supabase';

interface ResumeSemanticProps {
  resumeText: string;
  jobDescription: string;
}

interface SemanticResult {
  score: number;
  model: string;
}

interface AnalysisState {
  resumeText: string;
  jobDescription: string;
  result?: SemanticResult;
  error?: string;
}

const MAX_TEXT_LENGTH = 20_000;

function validResult(data: unknown): data is SemanticResult {
  if (!data || typeof data !== 'object') return false;
  const { score, model } = data as Partial<SemanticResult>;
  return typeof score === 'number' && Number.isFinite(score) && score >= -1 && score <= 1 && typeof model === 'string';
}

function describeFailure(error: unknown): string {
  // Supabase FunctionsHttpError wraps the function response, whose error text is sanitized.
  if (error && typeof error === 'object' && 'context' in error && error.context instanceof Response) {
    const { status } = error.context;
    if (status === 401 || status === 403) return 'Sign in again to run semantic analysis.';
    if (status === 429) return 'Semantic analysis is busy. Please retry later.';
    if (status === 504) return 'Semantic analysis timed out. Please retry.';
    if (status === 422 || status === 413) return 'The supplied text is too long or could not be processed. Try a shorter excerpt.';
    if (status === 503 || status === 404) return 'Semantic analysis is not configured or temporarily unavailable.';
  }
  return 'Semantic analysis is unavailable. Your lexical analysis is unaffected.';
}

//= openspec/changes/integrate-resumegpt/specs/resume-analysis/spec.md#requirement-semantic-similarity
//# The system SHALL support optional embedding-based similarity separately from lexical similarity and SHALL reject incompatible or invalid vectors.
//= openspec/changes/animate-workspace-loading/specs/workspace-loading/spec.md#requirement-semantic-comparison
//# An explicitly requested semantic comparison SHALL show a small delayed curious owl with its progress text only while pending.
export function ResumeSemantic({ resumeText, jobDescription }: Readonly<ResumeSemanticProps>) {
  const [state, setState] = useState<AnalysisState | null>(null);
  const [loading, setLoading] = useState(false);
  const inputsReady = Boolean(resumeText.trim() && jobDescription.trim());
  const oversized = resumeText.length > MAX_TEXT_LENGTH || jobDescription.length > MAX_TEXT_LENGTH;
  const current = state?.resumeText === resumeText && state.jobDescription === jobDescription ? state : null;

  const runSemanticAnalysis = async () => {
    if (loading || !inputsReady || oversized) return;
    const source = { resumeText, jobDescription };
    setState(null);
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('resume-semantic', {
        body: { ...source, consent: true },
      });
      if (error) {
        setState({ ...source, error: describeFailure(error) });
      } else if (validResult(data)) {
        setState({ ...source, result: data });
      } else {
        setState({ ...source, error: 'The semantic result was invalid. Your lexical analysis is unaffected.' });
      }
    } catch {
      setState({ ...source, error: 'Semantic analysis is unavailable. Your lexical analysis is unaffected.' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <section aria-labelledby="resume-semantic-heading" className="rounded-lg border border-gray-200 bg-white p-5 space-y-3">
      <h2 id="resume-semantic-heading" className="text-lg font-semibold text-gray-900">Optional semantic similarity</h2>
      <p className="text-sm text-gray-600">
        Compare the meaning of the resume and job description in addition to keyword overlap.
        Running this analysis sends both texts to OpenAI for embeddings. OfferPlus does not save the embeddings.
        Only continue if you are comfortable sharing these texts with the provider.
      </p>
      {oversized && <p className="text-sm text-amber-800">Each text must be 20,000 characters or fewer.</p>}
      <button
        type="button"
        disabled={!inputsReady || oversized || loading}
        onClick={() => { void runSemanticAnalysis(); }}
        className="rounded-md bg-[#861F41] px-4 py-2 text-sm font-semibold text-white hover:bg-[#621531] focus:ring-2 focus:ring-[#861F41] disabled:opacity-50"
      >
        {loading ? 'Comparing meaning…' : 'Send texts and compare meaning'}
      </button>
      {loading && (
        <OwlfferLoader mood="curious" size="small" message="Calculating semantic similarity." className="text-sm text-gray-600" />
      )}
      {current?.error && <p role="alert" className="text-sm text-red-700">{current.error}</p>}
      {current?.result && (
        <output className="block rounded-md bg-gray-50 p-4">
          <span className="block text-sm text-gray-600">Embedding cosine similarity</span>
          <span className="block text-2xl font-semibold text-gray-900">{current.result.score.toFixed(3)}</span>
          <span className="block text-xs text-gray-600">
            Range: −1 to 1. Higher values indicate more similar meanings. This is separate from lexical similarity
            and is not a hiring probability or ATS acceptance estimate. Model: {current.result.model}.
          </span>
        </output>
      )}
    </section>
  );
}
