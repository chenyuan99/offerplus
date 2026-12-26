import { recordUsage } from '../career/usage';
import { supabase } from '../lib/supabase';
import type { JobGPTMode, JobGPTResponse } from '../types/jobgpt';

export const JOBGPT_MODEL = 'gpt-4o-mini';

export interface JobGPTInput {
  mode: JobGPTMode;
  input: string;
  companyName?: string;
  resumeText?: string;
  jobTitle?: string;
  employer?: string;
  jobDescription?: string;
  consent: boolean;
}

function requestError(status: number | undefined): string {
  switch (status) {
    case 401: return 'Please sign in again to use JobGPT.';
    case 429: return 'JobGPT is busy. Please try again later.';
    case 413: return 'Your input is too long. Shorten it and try again.';
    case 400: return 'Check the selected mode, input and consent.';
    case 504: return 'JobGPT timed out. Please try again.';
    default: return 'JobGPT is temporarily unavailable. Please try again.';
  }
}

//= openspec/changes/integrate-jobgpt-profile/specs/jobgpt-integration/spec.md#requirement-authenticated-server-side-ai
//# The system SHALL generate JobGPT responses through an authenticated Edge Function using server-only provider credentials and explicit consent, with bounded inputs and sanitized errors.
export async function generateJobGPT(input: JobGPTInput): Promise<JobGPTResponse> {
  const { data, error } = await supabase.functions.invoke('jobgpt-prompt', {
    body: { ...input, model: JOBGPT_MODEL },
  });
  if (error) {
    const context = (error as { context?: { status?: number } }).context;
    throw new Error(requestError(context?.status));
  }
  if (typeof data?.response !== 'string' || !data.response.trim() || data.model !== JOBGPT_MODEL || data.mode !== input.mode) {
    throw new Error('JobGPT returned an invalid response.');
  }
  void recordUsage('jobgpt.generate');
  return {
    response: data.response,
    mode: input.mode,
    model: JOBGPT_MODEL,
    templateUsed: typeof data.templateUsed === 'string' ? data.templateUsed : input.mode,
    processingTime: typeof data.processingTime === 'number' ? data.processingTime : 0,
    systemPrompt: typeof data.systemPrompt === 'string' ? data.systemPrompt : undefined,
    usage: data.usage,
    userPrompt: typeof data.userPrompt === 'string' ? data.userPrompt : undefined,
  };
}
