import { Owlffer } from '../components/Owlffer';
import { OwlfferLoader } from '../components/OwlfferLoader';
import React, { useState, useEffect } from 'react';
import { FileText, AlertCircle, Zap } from 'lucide-react';
import { generateJobGPT, JOBGPT_MODEL } from '../services/jobgptService';
import { loadProfileResume } from '../services/profileResume';
import type { JobSelection } from '../services/resumeOpportunity';
import { useAuth } from '../hooks/useAuth';
import type { JobGPTMode, JobGPTState } from '../types/jobgpt';

const modeLabels: Record<JobGPTMode, string> = {
  why_company: 'Why Company',
  behavioral: 'Behavioral',
  general: 'General',
};

const initialState: JobGPTState = {
  mode: 'why_company',
  model: JOBGPT_MODEL,
  isLoading: false,
  error: null,
  input: '',
  output: '',
};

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

function JobGPTWorkspace({ userId, selection }: Readonly<{ userId: string; selection?: JobSelection }>) {
  const job = selection?.job;
  const version = selection?.version;
  const [state, setState] = useState<JobGPTState>(initialState);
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
  const needsOptIn = preview && state.mode === 'why_company';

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
  const [showPrompts, setShowPrompts] = useState(false);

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

  function handleModeChange(mode: JobGPTMode) {
    setState({ ...initialState, mode });
    setCompanyName(job?.company ?? '');
    setShowPrompts(false);
    setConsent(false);
  }

  function handleInputChange(event: React.ChangeEvent<HTMLTextAreaElement>) {
    setConsent(false);
    const input = event.target.value;
    setState(previous => ({ ...previous, input }));
  }

  async function handleSubmit() {
    if (state.isLoading || !consent || needsOptIn) return;
    const resumeText = includeResume && background.trim() ? background : undefined;
    const manualInput = includeResume ? '' : background;
    const input = state.mode === 'why_company' ? manualInput : state.input;
    const company = state.mode === 'why_company' ? companyName.trim() : undefined;
    if (state.mode === 'why_company' ? !company || (!input.trim() && !resumeText?.trim()) : !input.trim()) {
      setState(previous => ({ ...previous, error: state.mode === 'why_company'
        ? 'Enter a company and add your background if you aren’t including a resume.'
        : 'Please enter some text.' }));
      return;
    }
    setState(previous => ({ ...previous, isLoading: true, error: null, output: '', lastResponse: undefined }));
    try {
      const response = await generateJobGPT({
        mode: state.mode, input, companyName: company, resumeText, consent: true,
        ...(job && { jobTitle: job.title, employer: job.company, jobDescription: job.description }),
      });
      setState(previous => ({ ...previous, isLoading: false, output: response.response, lastResponse: response }));
    } catch (error) {
      setState(previous => ({ ...previous, isLoading: false, error: error instanceof Error ? error.message : 'JobGPT is temporarily unavailable.' }));
    } finally {
      setConsent(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 py-8 sm:py-12">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Page Header */}
        <div className="mb-8">
          <div className="flex items-center gap-2 mb-2">
            <Zap className="h-8 w-8 text-[#861F41]" />
            <h1 className="text-4xl font-bold text-gray-900">JobGPT Assistant</h1>
          </div>
          <p className="mt-2 text-gray-600 max-w-3xl">
            AI-powered assistant to help you craft compelling cover letters, improve your resume, and prepare for interviews.
          </p>
        </div>

        {job ? (
          <section className="bg-white rounded-lg shadow-sm p-6 mb-6 space-y-3 wrap-anywhere" aria-label="Selected job and resume">
            <h2 className="font-semibold">{job.title} · {job.company}</h2>
            <details>
              <summary className="cursor-pointer text-sm">Review job description</summary>
              <div className="max-h-60 overflow-auto whitespace-pre-wrap text-sm">{job.description || 'No saved description.'}</div>
            </details>
            {version && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={includeResume} disabled={state.isLoading}
                  onChange={event => toggleResume(event.target.checked)} />
                Include resume version “{version.name}” with my edits
              </label>
            )}
          </section>
        ) : null}
        {!version && <section className="bg-white rounded-lg shadow-sm p-6 mb-6" aria-label="Shared profile resume">
          <div className="flex items-center gap-2 mb-4">
            <FileText className="h-5 w-5 text-[#861F41]" />
            <h2 className="text-lg font-semibold text-gray-900">Profile resume (optional)</h2>
          </div>
          <p className="text-sm text-gray-600 mb-3">Use the same source resume as ResumeGPT. Import DOCX, text or Markdown in your Profile settings.</p>
          {profileLoading && <output className="block text-sm text-gray-500">Loading profile resume…</output>}
          {profileError && <p role="alert" className="text-sm text-red-700">Could not load your profile resume. You can still enter your own prompt.</p>}
          {!profileLoading && !profileError && (profileResume.trim() ? (
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={includeResume} disabled={state.isLoading}
                onChange={event => toggleResume(event.target.checked)} />
              <span>Include my saved profile resume with my edits</span>
            </label>
          ) : <p className="text-sm text-gray-500">No saved profile resume yet. You can still use JobGPT.</p>)}
          <a href="/profile#resume-settings" className="inline-block mt-3 text-sm font-medium text-[#861F41] hover:underline">Manage profile resume</a>
        </section>}

        {job && <section className="mb-4 flex flex-wrap gap-2" aria-label="JobGPT writing tasks">
          {['Cover letter', 'Application answer', 'Recruiter reply'].map(task =>
            <button className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm" key={task} disabled={state.isLoading}
              onClick={() => {
                handleModeChange('general');
                setState({ ...initialState, mode:'general', input: task + ' for this role. Use only my reviewed background. Ask about missing facts.\n' });
              }}>{task}</button>)}
        </section>}
        {/* Mode Selection */}
        <div className="bg-white rounded-lg shadow-sm p-6 mb-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Select Mode</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
            {[
              { mode: 'why_company' as JobGPTMode, label: 'Why Company', description: 'Company fit answers' },
              { mode: 'behavioral' as JobGPTMode, label: 'Behavioral', description: 'Interview questions' },
              { mode: 'general' as JobGPTMode, label: 'General', description: 'Custom prompts' }
            ].map(({ mode, label, description }) => (
              <button
                key={mode}
                onClick={() => handleModeChange(mode)}
                disabled={state.isLoading}
                className={`p-4 rounded-lg border-2 transition-all ${
                  state.mode === mode
                    ? 'border-[#861F41] bg-[#861F41]/10 text-gray-900'
                    : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'
                }`}
              >
                <div className="font-medium text-sm">{label}</div>
                <div className="text-xs text-gray-500 mt-1">{description}</div>
              </button>
            ))}
          </div>

          <p className="mb-4 text-sm text-gray-600">AI model: GPT-4o mini · Requests use OfferPlus's authenticated server.</p>

          {/* Input Fields */}
          {state.mode === 'why_company' ? (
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
                  disabled={state.isLoading}
                  value={companyName}
                  onChange={(e) => { setCompanyName(e.target.value); setConsent(false); }}
                />
              </div>
            </div>
          ) : (
            <div className="mb-6">
              <label htmlFor="input" className="block text-sm font-medium text-gray-700 mb-2">
                {state.mode === 'behavioral' ? 'Question' : 'Your Prompt'}
              </label>
              <textarea
                id="input"
                className="w-full h-32 px-3 py-2 border border-gray-300 rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#861F41] focus:border-[#861F41] resize-none"
                placeholder={getPlaceholder(state.mode)}
                maxLength={20000}
                disabled={state.isLoading}
                value={state.input}
                onChange={handleInputChange}
              />
            </div>
          )}

          {(state.mode === 'why_company' || includeResume) && (
            <div className="mb-6 space-y-2 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="background" className="font-medium text-gray-700">Your Background & Experience</label>
                <button type="button" className="font-medium text-[#861F41] hover:underline" disabled={state.isLoading}
                  onClick={() => { toggleResume(false); setManual(''); setEditedResume(undefined); }}>Clear background</button>
              </div>
              <p id="background-source" className="text-gray-600">
                {showingResume ? backgroundSource(selection) + ' · Edits apply only in JobGPT.' : 'Manual entry'}
                {preview && ' Select Include my saved profile resume above to send this text, or clear it to enter your own.'}
              </p>
              <textarea id="background" aria-describedby="background-source"
                className="w-full h-44 px-3 py-2 border border-gray-300 rounded-md focus:ring-1 focus:ring-[#861F41] resize-y"
                placeholder="Your skills, experience, and what excites you about this type of work..."
                maxLength={20000} disabled={state.isLoading} value={background}
                onChange={event => changeBackground(event.target.value)} />
            </div>
          )}

          {/* Error Alert */}
          {state.error && (
            <div role="alert" className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
              <p className="text-red-800 text-sm">{state.error}</p>
            </div>
          )}

          <label className="flex items-start gap-2 mb-4 text-sm text-gray-700">
            <input type="checkbox" checked={consent} disabled={state.isLoading || needsOptIn} onChange={event => setConsent(event.target.checked)} />
            <span>{job
              ? 'I agree to send my prompt, employer, role, saved job description and any selected resume text to OpenAI.'
              : 'I agree to send my prompt and any selected profile resume text to OpenAI to generate a response.'}</span>
          </label>
          {/* Action Button */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={handleSubmit}
              disabled={state.isLoading || !consent || needsOptIn}
              className="inline-flex items-center gap-2 px-6 py-2 bg-[#861F41] text-white rounded-md hover:bg-[#621531] focus:outline-hidden focus:ring-2 focus:ring-[#861F41] focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium"
            >
              {state.isLoading ? (
                <>
                  <Owlffer mood="curious" size={24} />
                  Generating...
                </>
              ) : (
                <>
                  <Zap className="h-4 w-4" />
                  Generate
                </>
              )}
            </button>
            {state.isLoading && (
              <span className="text-sm text-gray-600">
                Using GPT-4o mini
              </span>
            )}
          </div>
        </div>

        {/* Output Section */}
        {state.output && (
          <div className="bg-white rounded-lg shadow-sm p-6">
            {/* Prompts Section */}
            {(state.lastResponse?.systemPrompt || state.lastResponse?.userPrompt) && (
              <div className="mb-6 border-b border-gray-200 pb-4">
                <button
                  onClick={() => setShowPrompts(!showPrompts)}
                  className="flex items-center justify-between w-full text-left hover:text-[#861F41] transition-colors"
                >
                  <h3 className="text-sm font-medium text-gray-700">View Prompts</h3>
                  <span className={`transform transition-transform ${showPrompts ? 'rotate-180' : ''}`}>
                    ▼
                  </span>
                </button>
                {showPrompts && (
                  <div className="mt-4 space-y-4">
                    {state.lastResponse?.systemPrompt && (
                      <div>
                        <h4 className="text-xs font-semibold text-gray-600 mb-2">System Prompt</h4>
                        <div className="bg-gray-50 rounded-sm p-3 text-sm text-gray-700 whitespace-pre-wrap max-h-40 overflow-y-auto border border-gray-200">
                          {state.lastResponse.systemPrompt}
                        </div>
                      </div>
                    )}
                    {state.lastResponse?.userPrompt && (
                      <div>
                        <h4 className="text-xs font-semibold text-gray-600 mb-2">User Prompt</h4>
                        <div className="bg-gray-50 rounded-sm p-3 text-sm text-gray-700 whitespace-pre-wrap max-h-40 overflow-y-auto border border-gray-200">
                          {state.lastResponse.userPrompt}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="mb-4">
              <h2 className="text-lg font-semibold text-gray-900 mb-3">Generated Response</h2>
              <div className="flex items-center flex-wrap gap-2">
                <span className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-[#861F41]/10 text-[#861F41]">
                  GPT-4o mini
                </span>
                <span className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-gray-100 text-gray-700">
                  {modeLabels[state.lastResponse?.mode ?? state.mode]}
                </span>
                {state.lastResponse?.templateUsed && (
                  <span className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-green-100 text-green-700">
                    Template: {state.lastResponse.templateUsed}
                  </span>
                )}
                {state.lastResponse?.processingTime && (
                  <span className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-blue-100 text-blue-700">
                    {state.lastResponse.processingTime}ms
                  </span>
                )}
              </div>
            </div>

            <div className="bg-gray-50 rounded-sm p-4 mb-4">
              <p className="text-gray-900 whitespace-pre-wrap leading-relaxed">{state.output}</p>
            </div>

            {state.lastResponse?.usage && (
              <div className="text-xs text-gray-500 pt-3 border-t border-gray-200">
                <div className="space-y-1">
                  <div>Tokens used: {state.lastResponse.usage.totalTokens} total</div>
                  <div className="text-gray-400">
                    ({state.lastResponse.usage.promptTokens} prompt + {state.lastResponse.usage.completionTokens} completion)
                  </div>
                </div>
              </div>
            )}

          </div>
        )}
      </div>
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
