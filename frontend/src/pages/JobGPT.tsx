import { Owlffer } from '../components/Owlffer';
import { OwlfferLoader } from '../components/OwlfferLoader';
import React, { useState, useEffect } from 'react';
import { FileText, AlertCircle, Check, Copy, Zap } from 'lucide-react';
import { generateJobGPT, type JobGPTInput } from '../services/jobgptService';
import { loadProfileResume } from '../services/profileResume';
import type { JobSelection } from '../services/resumeOpportunity';
import { useAuth } from '../hooks/useAuth';
import type { JobGPTMode, JobGPTResponse } from '../types/jobgpt';

const modes: { mode: JobGPTMode; label: string; description: string }[] = [
  { mode: 'why_company', label: 'Why Company', description: 'Company fit answers' },
  { mode: 'behavioral', label: 'Behavioral', description: 'Interview questions' },
  { mode: 'general', label: 'General', description: 'Custom prompts' },
];

interface Draft {
  input: string;
  error: string | null;
  response?: JobGPTResponse;
}

const emptyDraft: Draft = { input: '', error: null };
const emptyDrafts: Record<JobGPTMode, Draft> = {
  why_company: emptyDraft, behavioral: emptyDraft, general: emptyDraft,
};

const quickTasks = ['Cover letter', 'Application answer', 'Recruiter reply'];

function starterPrompt(task: string, hasJob: boolean) {
  const target = hasJob ? 'this role' : '[role] at [company]';
  return `${task} for ${target}. Use only my reviewed background. Ask about missing facts.\n`;
}

//= openspec/changes/integrate-owlffer-web/specs/website-mascot/spec.md#requirement-ai-feedback
//# JobGPT and ResumeGPT SHALL show the curious owl during generation and ResumeGPT SHALL show discovery alongside local match results.
//= openspec/changes/animate-workspace-loading/specs/workspace-loading/spec.md#requirement-workspace-startup
//# JobGPT and ResumeGPT SHALL show a loading label immediately and the curious owl after 250 ms while opening.
export function JobGPT({ selection }: Readonly<{ selection?: JobSelection }>) {
  const { user, loading } = useAuth();
  if (loading) return <OwlfferLoader mood="curious" message="Loading JobGPT…" />;
  if (!user) return <p>Sign in to use JobGPT.</p>;
  return <JobGPTWorkspace key={user.id} userId={user.id} selection={selection} />;
}

//= openspec/changes/connect-resume-opportunities/specs/resume-opportunities/spec.md#requirement-jobgpt-handoff
//# JobGPT SHALL accept the selected opportunity and saved version by ID and require consent before sending their text.
//= openspec/changes/improve-resume-workflows/specs/resume-workflows/spec.md#requirement-editable-background
//# JobGPT SHALL prefer explicit, confirmed, draft and profile sources in that order and send edited background only once after consent.
function backgroundSource(selection?: JobSelection) {
  if (!selection?.version) return 'Profile resume';
  if (selection.explicitVersionId) return 'Selected version';
  return selection.job.confirmedId === selection.version.id ? 'Submitted resume' : 'Linked draft';
}

//= openspec/changes/improve-jobgpt-workspace/specs/jobgpt-workspace/spec.md#requirement-generation-guidance
//# JobGPT SHALL explain beside the generate button which confirmation is missing without relaxing consent.
function missingConfirmation(needsOptIn: boolean, consent: boolean) {
  if (needsOptIn) return 'Include your profile resume above, or clear the background to enter your own.';
  return consent ? '' : 'Tick the box above to confirm what you’re sending. JobGPT asks each time.';
}

function missingInput({ mode, input, companyName, resumeText }: JobGPTInput) {
  if (mode !== 'why_company') return input.trim() ? null : 'Please enter some text.';
  return companyName && (input.trim() || resumeText?.trim()) ? null
    : 'Enter a company and add your background if you aren’t including a resume.';
}

interface ProfileResumeCardProps {
  loading: boolean;
  failed: boolean;
  available: boolean;
  included: boolean;
  disabled: boolean;
  onToggle: (include: boolean) => void;
}

function ProfileResumeCard({ loading, failed, available, included, disabled, onToggle }: Readonly<ProfileResumeCardProps>) {
  return (
    <section className="bg-white rounded-lg shadow-sm p-4 sm:p-6 mb-4 sm:mb-6" aria-label="Shared profile resume">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        <FileText className="h-5 w-5 shrink-0 text-[#861F41]" aria-hidden="true" />
        {loading && <output className="text-gray-500">Loading profile resume…</output>}
        {failed && <p role="alert" className="text-red-700">Could not load your profile resume. You can still enter your own prompt.</p>}
        {!loading && !failed && (available ? (
          <label className="flex items-center gap-2 text-gray-700">
            <input type="checkbox" checked={included} disabled={disabled}
              onChange={event => onToggle(event.target.checked)} />
            <span>Include my saved profile resume with my edits</span>
          </label>
        ) : <p className="text-gray-600">No saved profile resume yet (optional).</p>)}
        <a href="/profile#resume-settings" className="font-medium text-[#861F41] hover:underline">Manage profile resume</a>
      </div>
    </section>
  );
}

function JobGPTWorkspace({ userId, selection }: Readonly<{ userId: string; selection?: JobSelection }>) {
  const job = selection?.job;
  const version = selection?.version;
  const [mode, setMode] = useState<JobGPTMode>('why_company');
  const [drafts, setDrafts] = useState(emptyDrafts);
  const [isLoading, setIsLoading] = useState(false);
  const draft = drafts[mode];
  const response = draft.response;
  const [profileResume, setProfileResume] = useState('');
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState(false);
  const [includeResume, setIncludeResume] = useState(Boolean(version));
  const [consent, setConsent] = useState(false);
  const [companyName, setCompanyName] = useState(job?.company ?? '');
  const [manual, setManual] = useState<string>();
  const [editedResume, setEditedResume] = useState<string>();
  const source = version?.resume_text ?? profileResume;
  const preview = Boolean(job && source.trim() && manual === undefined && !includeResume);
  const showingResume = includeResume || preview;
  const background = showingResume ? editedResume ?? source : manual ?? '';
  const needsOptIn = preview && mode === 'why_company';

  function toggleResume(include: boolean) {
    setIncludeResume(include);
    setManual(previous => previous ?? '');
    setConsent(false);
  }

  function changeBackground(text: string) {
    if (showingResume) setEditedResume(text);
    else setManual(text);
    setConsent(false);
  }

  function updateDraft(target: JobGPTMode, changes: Partial<Draft>) {
    setDrafts(previous => ({ ...previous, [target]: { ...previous[target], ...changes } }));
  }

  //= openspec/changes/integrate-jobgpt-profile/specs/jobgpt-integration/spec.md#requirement-shared-resume-context
  //# The system SHALL load only the authenticated user's canonical profile resume for JobGPT and include it in an AI request only when the user explicitly selects it.
  useEffect(() => {
    if (version) return;
    let active = true;
    loadProfileResume(userId).then(text => {
      if (active && text.trim()) {
        setProfileResume(text);
        setConsent(false);
      }
    }).catch(() => {
      if (active) setProfileError(true);
    }).finally(() => {
      if (active) setProfileLoading(false);
    });
    return () => { active = false; };
  }, [userId, version]);

  //= openspec/changes/improve-jobgpt-workspace/specs/jobgpt-workspace/spec.md#requirement-retained-mode-drafts
  //# JobGPT SHALL keep each mode's prompt and answer in memory while the workspace is open and require new consent after a mode change.
  function handleModeChange(next: JobGPTMode) {
    if (next === mode) return;
    setMode(next);
    setConsent(false);
  }

  //= openspec/changes/improve-jobgpt-workspace/specs/jobgpt-workspace/spec.md#requirement-task-first-layout
  //# JobGPT SHALL present writing tasks before resume options and offer task shortcuts with or without a selected job.
  function startTask(task: string) {
    const starters = quickTasks.map(item => starterPrompt(item, Boolean(job)));
    const written = drafts.general.input;
    const keep = starters.includes(written) ? '' : written;
    updateDraft('general', { input: starterPrompt(task, Boolean(job)) + keep, error: null });
    setMode('general');
    setConsent(false);
  }

  async function handleSubmit() {
    if (isLoading || !consent || needsOptIn) return;
    const manualInput = includeResume ? '' : background;
    const request: JobGPTInput = {
      mode, consent: true,
      input: mode === 'why_company' ? manualInput : draft.input,
      companyName: mode === 'why_company' ? companyName.trim() : undefined,
      resumeText: includeResume && background.trim() ? background : undefined,
      ...(job && { jobTitle: job.title, employer: job.company, jobDescription: job.description }),
    };
    const problem = missingInput(request);
    if (problem) {
      updateDraft(mode, { error: problem });
      return;
    }
    setIsLoading(true);
    updateDraft(mode, { error: null });
    try {
      const generated = await generateJobGPT(request);
      updateDraft(mode, { response: generated });
    } catch (error) {
      updateDraft(mode, { error: error instanceof Error ? error.message : 'JobGPT is temporarily unavailable.' });
    } finally {
      setIsLoading(false);
      setConsent(false);
    }
  }

  const guidance = missingConfirmation(needsOptIn, consent);

  return (
    <div className="max-w-4xl mx-auto">
      {/*
      //= openspec/changes/improve-jobgpt-workspace/specs/jobgpt-workspace/spec.md#requirement-compact-layout
      //# JobGPT SHALL use the app container without a second frame and keep modes and resume status compact on phones.
      */}
        {/* Page Header */}
        <div className="mb-4 sm:mb-8">
          <div className="flex items-center gap-2 mb-2">
            <Zap className="h-6 w-6 sm:h-8 sm:w-8 shrink-0 text-[#861F41]" />
            <h1 className="text-2xl sm:text-4xl font-bold text-gray-900">JobGPT Assistant</h1>
          </div>
          <p className="mt-2 text-gray-600 max-w-3xl">
            Draft cover letters and application answers, and prepare for interviews.
          </p>
        </div>

        {job ? (
          <section className="bg-white rounded-lg shadow-sm p-4 sm:p-6 mb-4 sm:mb-6 space-y-3 wrap-anywhere" aria-label="Selected job and resume">
            <h2 className="font-semibold">{job.title} · {job.company}</h2>
            <details>
              <summary className="cursor-pointer text-sm">Review job description</summary>
              <div className="max-h-60 overflow-auto whitespace-pre-wrap text-sm">{job.description || 'No saved description.'}</div>
            </details>
            {version && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={includeResume} disabled={isLoading}
                  onChange={event => toggleResume(event.target.checked)} />
                Include resume version “{version.name}” with my edits
              </label>
            )}
          </section>
        ) : null}
        <section className="bg-white rounded-lg shadow-sm p-4 sm:p-6 mb-4 sm:mb-6" aria-labelledby="jobgpt-task">
          <h2 id="jobgpt-task" className="text-lg font-semibold text-gray-900 mb-4">What do you need?</h2>
          {/*
          //= openspec/changes/improve-jobgpt-workspace/specs/jobgpt-workspace/spec.md#requirement-selected-mode-semantics
          //# JobGPT SHALL expose the selected mode to assistive technology.
          */}
          <fieldset className="grid grid-cols-3 gap-2 sm:gap-3">
            <legend className="sr-only">Mode</legend>
            {modes.map(({ mode: option, label, description }) => (
              <button
                key={option}
                type="button"
                aria-pressed={mode === option}
                onClick={() => handleModeChange(option)}
                disabled={isLoading}
                className={`px-1 py-3 sm:p-4 rounded-lg border-2 transition-all ${
                  mode === option
                    ? 'border-[#861F41] bg-[#861F41]/10 text-gray-900'
                    : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'
                }`}
              >
                <div className="font-medium text-sm">{label}</div>
                <div className="hidden sm:block text-xs text-gray-500 mt-1">{description}</div>
              </button>
            ))}
          </fieldset>
          <section className="mt-4 flex flex-wrap items-center gap-2" aria-label="JobGPT writing tasks">
            <span className="text-sm text-gray-600">Or start with:</span>
            {quickTasks.map(task =>
              <button type="button" className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm" key={task} disabled={isLoading}
                onClick={() => startTask(task)}>{task}</button>)}
          </section>
        </section>
        {!version && (
          <ProfileResumeCard loading={profileLoading} failed={profileError} available={Boolean(profileResume.trim())}
            included={includeResume} disabled={isLoading} onToggle={toggleResume} />
        )}

        <div className="bg-white rounded-lg shadow-sm p-4 sm:p-6 mb-4 sm:mb-6">
          {/* Input Fields */}
          {mode === 'why_company' ? (
            <div className="mb-6 space-y-4">
              <div>
                <label htmlFor="company" className="block text-sm font-medium text-gray-700 mb-2">
                  Company Name
                </label>
                <input
                  id="company"
                  type="text"
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#861F41] focus:border-[#861F41]"
                  placeholder="e.g., Google, Stripe, Microsoft"
                  maxLength={200}
                  disabled={isLoading}
                  value={companyName}
                  onChange={(e) => { setCompanyName(e.target.value); setConsent(false); }}
                />
              </div>
            </div>
          ) : (
            <div className="mb-6">
              <label htmlFor="input" className="block text-sm font-medium text-gray-700 mb-2">
                {mode === 'behavioral' ? 'Question' : 'Your Prompt'}
              </label>
              <textarea
                id="input"
                className="w-full h-32 px-3 py-2 border border-gray-300 rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#861F41] focus:border-[#861F41] resize-none"
                placeholder={getPlaceholder(mode)}
                maxLength={20000}
                disabled={isLoading}
                value={draft.input}
                onChange={event => { updateDraft(mode, { input: event.target.value }); setConsent(false); }}
              />
            </div>
          )}

          {(mode === 'why_company' || includeResume) && (
            <div className="mb-6 space-y-2 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="background" className="font-medium text-gray-700">Your Background & Experience</label>
                <button type="button" className="font-medium text-[#861F41] hover:underline" disabled={isLoading}
                  onClick={() => { toggleResume(false); setManual(''); setEditedResume(undefined); }}>Clear background</button>
              </div>
              <p id="background-source" className="text-gray-600">
                {showingResume ? backgroundSource(selection) + ' · Edits apply only in JobGPT.' : 'Manual entry'}
                {preview && ' Select Include my saved profile resume above to send this text, or clear it to enter your own.'}
              </p>
              <textarea id="background" aria-describedby="background-source"
                className="w-full h-32 sm:h-44 px-3 py-2 border border-gray-300 rounded-md focus:ring-1 focus:ring-[#861F41] resize-y"
                placeholder="Your skills, experience, and what excites you about this type of work..."
                maxLength={20000} disabled={isLoading} value={background}
                onChange={event => changeBackground(event.target.value)} />
            </div>
          )}

          {/* Error Alert */}
          {draft.error && (
            <div role="alert" className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
              <p className="text-red-800 text-sm">{draft.error}</p>
            </div>
          )}

          <label className="flex items-start gap-2 mb-4 text-sm text-gray-700">
            <input type="checkbox" checked={consent} disabled={isLoading || needsOptIn} onChange={event => setConsent(event.target.checked)} />
            <span>{job
              ? 'I agree to send my prompt, employer, role, saved job description and any selected resume text to OpenAI.'
              : 'I agree to send my prompt and any selected profile resume text to OpenAI to generate a response.'}</span>
          </label>
          {/* Action Button */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleSubmit}
              disabled={isLoading || !consent || needsOptIn}
              aria-describedby={guidance && !isLoading ? 'generate-guidance' : undefined}
              className="inline-flex items-center gap-2 px-6 py-2 bg-[#861F41] text-white rounded-md hover:bg-[#621531] focus:outline-hidden focus:ring-2 focus:ring-[#861F41] focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium"
            >
              {isLoading ? (
                <>
                  <Owlffer mood="curious" size={24} />
                  Generating...
                </>
              ) : (
                <>
                  <Zap className="h-4 w-4" />
                  {response ? 'Generate again' : 'Generate'}
                </>
              )}
            </button>
            {isLoading && (
              <span className="text-sm text-gray-600">
                Using GPT-4o mini
              </span>
            )}
            {guidance && !isLoading && <p id="generate-guidance" className="text-sm text-gray-600">{guidance}</p>}
          </div>
          <p className="mt-4 text-xs text-gray-500">AI model: GPT-4o mini · Requests use OfferPlus's authenticated server.</p>
        </div>

        {response && <Answer key={mode} response={response} />}
    </div>
  );
}

//= openspec/changes/improve-jobgpt-workspace/specs/jobgpt-workspace/spec.md#requirement-answer-first-results
//# JobGPT SHALL show the generated answer with a copy action before collapsed generation details.
function Answer({ response }: Readonly<{ response: JobGPTResponse }>) {
  return (
    <section className="bg-white rounded-lg shadow-sm p-4 sm:p-6" aria-labelledby="jobgpt-answer">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 id="jobgpt-answer" className="text-lg font-semibold text-gray-900">Generated Response</h2>
        <CopyAnswer key={response.response} text={response.response} />
      </div>
      <p className="bg-gray-50 rounded-sm p-4 text-gray-900 whitespace-pre-wrap wrap-anywhere leading-relaxed">{response.response}</p>
      <details className="mt-4 text-sm text-gray-600">
        <summary className="cursor-pointer">Generation details</summary>
        <div className="mt-3 space-y-3">
          <p>GPT-4o mini · Template: {response.templateUsed} · {response.processingTime}ms</p>
          {response.usage && (
            <p>
              Tokens used: {response.usage.totalTokens} total ({response.usage.promptTokens} prompt + {response.usage.completionTokens} completion)
            </p>
          )}
          {response.systemPrompt && <PromptText title="System Prompt" text={response.systemPrompt} />}
          {response.userPrompt && <PromptText title="User Prompt" text={response.userPrompt} />}
        </div>
      </details>
    </section>
  );
}

function PromptText({ title, text }: Readonly<{ title: string; text: string }>) {
  return (
    <div>
      <h3 className="text-xs font-semibold text-gray-600 mb-2">{title}</h3>
      <div className="bg-gray-50 rounded-sm p-3 text-gray-700 whitespace-pre-wrap max-h-40 overflow-y-auto border border-gray-200">{text}</div>
    </div>
  );
}

function CopyAnswer({ text }: Readonly<{ text: string }>) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <output className="text-sm text-gray-600">
        {status === 'copied' && 'Copied to clipboard'}
        {status === 'failed' && 'Couldn’t copy. Select the text and copy it manually.'}
      </output>
      <button type="button" onClick={copy}
        className="inline-flex items-center gap-2 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
        {status === 'copied' ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
        Copy
      </button>
    </div>
  );
}

function getPlaceholder(mode: JobGPTMode): string {
  switch (mode) {
    case 'why_company':
      return 'Enter the company name...';
    case 'behavioral':
      return 'Enter the behavioral question...';
    case 'general':
      return 'Enter your prompt...';
    default:
      return 'Enter your text here...';
  }
}
