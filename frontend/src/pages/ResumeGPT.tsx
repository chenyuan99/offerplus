import { recordUsage } from '../career/usage';
import { CareerLibrary } from '../career/Library';
import { EmployerContext } from '../career/Context';
import { Panel } from '../career/ui';
import { Owlffer } from '../components/Owlffer';
import { OwlfferLoader } from '../components/OwlfferLoader';
import { useContext, useEffect, useRef, useState } from 'react';
import { ArrowUp, BriefcaseBusiness, ChartColumn, FileText, Layers, ShieldCheck } from 'lucide-react';
import {
  analyzeResume,
  MAX_RESUME_MATCH_TEXT_LENGTH,
  rankJobs,
} from '../../../supabase/functions/_shared/resume-match.ts';
import { useAuth } from '../hooks/useAuth';
import { supabase } from '../lib/supabase';
import { ResumeVersions } from '../components/ResumeVersions';
import { RenderCvEditor } from '../components/RenderCvEditor';
import { ResumeImport } from '../components/ResumeImport';
import { OpportunityActions } from '../components/OpportunityActions';
import { workspaceHref, type JobSelection } from '../services/resumeOpportunity';
import { useRememberDraft, WorkspaceDrafts } from '../services/workspaceDrafts';
import { JobPicker } from '../components/JobPicker';
import { Link } from 'react-router-dom';
import { ResumeSemantic } from '../components/ResumeSemantic';
import { loadProfileResume, saveProfileResume } from '../services/profileResume';

type Analysis = ReturnType<typeof analyzeResume>;

const panel = 'rounded-xl border border-gray-200 bg-white p-4 sm:p-6 shadow-sm space-y-4';
const textAction = 'inline-flex items-center gap-1.5 py-2 text-sm font-medium text-[#861F41] hover:underline';
const field = 'w-full rounded-md border border-gray-300 p-3 text-sm text-gray-900 focus-visible:outline-2 focus-visible:outline-[#861F41]';
const primary = 'rounded-md bg-[#861F41] px-4 py-2 text-sm font-semibold text-white hover:bg-[#621531] disabled:opacity-50';
const secondary = 'rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50';

function KeywordList({ title, keywords, tone }: Readonly<{ title: string; keywords: string[]; tone?: string }>) {
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-gray-900">{title} ({keywords.length})</h3>
      {keywords.length ? (
        <ul className="flex flex-wrap gap-2">
          {keywords.map(keyword => (
            <li key={keyword} className={`rounded-md px-2 py-1 text-sm break-all ${tone ?? 'bg-gray-100 text-gray-700'}`}>
              {keyword}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-gray-500">None</p>}
    </div>
  );
}

function SimilarityMetric({ label, value }: Readonly<{ label: string; value: number }>) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-gray-700">{label}</p>
      <p className="text-3xl font-semibold text-gray-900 tabular-nums">{value}%</p>
      <progress aria-label={label} value={value} max={100}
        className="block h-2 w-full appearance-none overflow-hidden rounded-full border-0 bg-gray-200 text-[#861F41] [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:bg-current [&::-moz-progress-bar]:bg-current" />
    </div>
  );
}

function focusSection(element: HTMLElement | null) {
  element?.focus({ preventScroll: true });
  element?.scrollIntoView?.({ block: 'start' });
}

interface EditorProps {
  id: 'resume-text' | 'job-description';
  inputRef?: React.Ref<HTMLTextAreaElement>;
  label: string;
  value: string;
  placeholder: string;
  onChange: (text: string) => void;
}

function TextEditor({ id, label, value, placeholder, onChange, inputRef }: Readonly<EditorProps>) {
  const Icon = id === 'resume-text' ? FileText : BriefcaseBusiness;
  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="flex items-center gap-2 font-semibold text-gray-900">
          <Icon aria-hidden="true" className="size-4 text-[#861F41]" />{label}
        </label>
        <span id={id + '-count'} className="text-xs tabular-nums text-gray-500">
          {value.length.toLocaleString('en-US')} / {MAX_RESUME_MATCH_TEXT_LENGTH.toLocaleString('en-US')}
          <span className="sr-only"> characters</span>
        </span>
      </div>
      <textarea ref={inputRef} id={id} aria-describedby={id + '-count'} value={value}
        className={`${field} block min-h-36 scroll-mt-32 resize-y bg-gray-50 leading-6 md:min-h-64`}
        rows={6} maxLength={MAX_RESUME_MATCH_TEXT_LENGTH}
        onChange={event => onChange(event.target.value)} placeholder={placeholder} />
    </div>
  );
}

//= openspec/changes/integrate-owlffer-web/specs/website-mascot/spec.md#requirement-ai-feedback
//# JobGPT and ResumeGPT SHALL show the curious owl during generation and ResumeGPT SHALL show discovery alongside local match results.
function AnalysisResults({ analysis, onEdit }: Readonly<{ analysis: Analysis; onEdit: () => void }>) {
  const results = useRef<HTMLElement>(null);
  useEffect(() => { focusSection(results.current); }, [analysis]);
  return (
    <section ref={results} tabIndex={-1} className={`${panel} scroll-mt-20 focus-visible:outline-[#861F41]`} aria-label="Resume match results">
      <div className="flex flex-wrap items-center gap-2">
        <Owlffer mood="discovery" size={40} />
        <h2 className="grow text-lg font-semibold text-gray-900">Match analysis</h2>
        <button type="button" className={textAction} onClick={onEdit}>
          <ArrowUp aria-hidden="true" className="size-4" /> Edit resume
        </button>
      </div>
      <div className="grid gap-4 rounded-lg bg-gray-50 p-4 sm:grid-cols-2 sm:gap-8">
        <SimilarityMetric label="Text similarity" value={analysis.similarityScore} />
        <SimilarityMetric label="Job keyword coverage" value={analysis.keywordCoverage} />
      </div>
      {analysis.requiredKeywords && <p className="text-sm wrap-anywhere"><strong>Required</strong> · {analysis.requiredKeywords.join(', ')}</p>}
      {analysis.preferredKeywords && <p className="text-sm wrap-anywhere"><strong>Preferred</strong> · {analysis.preferredKeywords.join(', ')}</p>}
      <div className="grid gap-5 md:grid-cols-2">
        <KeywordList tone="bg-green-50 text-green-800" title="Matched keywords" keywords={analysis.matchedKeywords} />
        <div className="space-y-2">
          <KeywordList tone="bg-amber-50 text-amber-800" title="Missing keywords" keywords={analysis.missingKeywords} />
          {analysis.missingKeywords.length > 0 && <p className="text-xs text-gray-600">Only add skills you actually have.</p>}
        </div>
      </div>
      <p className="text-sm text-gray-600">
        Similarity compares term frequency. Coverage shows the share of job keywords in your resume.
        These scores are not hiring probabilities or predictions of ATS acceptance.
      </p>
      <details className="text-sm">
        <summary className="cursor-pointer text-gray-700 font-medium">Resume-only keywords ({analysis.resumeOnlyKeywords.length})</summary>
        <div className="mt-2">
          <KeywordList title="Resume-only terms" keywords={analysis.resumeOnlyKeywords} />
        </div>
      </details>
    </section>
  );
}

const guidanceActions = {
  highlight: 'Highlight this existing evidence when tailoring your resume.',
  reorder: 'Move this relevant evidence higher within its current section.',
  clarify: 'Clarify how this existing evidence relates to the job requirement without adding new facts.',
} as const;

type GuidanceAction = keyof typeof guidanceActions;
type Guidance = { action: GuidanceAction; evidence: string; requirement: string };

function isGuidance(value: unknown, resume: string, job: string): value is Guidance {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  return typeof item.action === 'string'
    && Object.prototype.hasOwnProperty.call(guidanceActions, item.action)
    && typeof item.evidence === 'string' && item.evidence.trim().length >= 5
    && item.evidence.length <= 400 && resume.includes(item.evidence)
    && typeof item.requirement === 'string' && item.requirement.trim().length >= 3
    && item.requirement.length <= 300 && job.includes(item.requirement);
}

function parseGuidance(data: unknown, resume: string, job: string): Guidance[] {
  if (typeof data !== 'object' || data === null || !('suggestions' in data) || !Array.isArray(data.suggestions)) {
    throw new Error('Invalid guidance response');
  }
  const guidance = data.suggestions.filter((value): value is Guidance => isGuidance(value, resume, job));
  return [...new Map(guidance.map(item => [
    JSON.stringify([item.action, item.evidence, item.requirement]),
    { action: item.action, evidence: item.evidence, requirement: item.requirement },
  ])).values()].slice(0, 5);
}

function TailoringGuidance({
  resumeText,
  jobDescription,
}: Readonly<{ resumeText: string; jobDescription: string }>) {
  const [busy, setBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<Guidance[] | null>(null);
  const [error, setError] = useState('');

  async function generate() {
    setBusy(true);
    setSuggestions(null);
    setError('');
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('resume-tailor', {
        body: { resumeText, jobDescription, consent: true },
      });
      if (invokeError) throw invokeError;
      setSuggestions(parseGuidance(data, resumeText, jobDescription));
      void recordUsage('resumegpt.guidance');
    } catch {
      setError('AI guidance is unavailable. You can still use the local match analysis.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={panel} aria-label="Optional resume tailoring">
      <h2 className="text-lg font-semibold text-gray-900">Tailoring guidance</h2>
      <p className="text-sm text-gray-600">
        This optional action sends the resume and job description shown above to OpenAI via the OfferPlus server.
        Suggestions cite exact source text. Review their relevance before applying them; your resume is never changed automatically.
      </p>
      <button type="button" className={`${secondary} inline-flex items-center gap-2`} disabled={busy} onClick={() => void generate()}>
        {busy && <Owlffer mood="curious" size={24} />}
        {busy ? 'Generating guidance…' : 'Generate AI guidance'}
      </button>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {suggestions !== null && (
        <output className="block space-y-3">
          {suggestions.length ? suggestions.map(item => (
            <span className="block border-l-2 border-[#861F41] pl-3 text-sm space-y-1" key={JSON.stringify(item)}>
              <span className="block font-medium text-gray-900">{guidanceActions[item.action]}</span>
              <span className="block"><span className="font-medium">Resume evidence:</span> “{item.evidence}”</span>
              <span className="block"><span className="font-medium">Job requirement:</span> “{item.requirement}”</span>
            </span>
          )) : <span className="block">No verified source-based suggestions were returned.</span>}
        </output>
      )}
    </section>
  );
}

function JobRanking({ resumeText }: Readonly<{ resumeText: string }>) {
  const [jobs, setJobs] = useState([{ id: '1', description: '' }, { id: '2', description: '' }]);
  const [submitted, setSubmitted] = useState<{ resume: string; results: ReturnType<typeof rankJobs> } | null>(null);
  const [error, setError] = useState('');

  function rank() {
    if (!resumeText.trim() || resumeText.length > MAX_RESUME_MATCH_TEXT_LENGTH) {
      setError('Enter a valid resume above first.');
      return;
    }
    if (jobs.some(job => !job.description.trim() || job.description.length > MAX_RESUME_MATCH_TEXT_LENGTH)) {
      setError('Enter a valid description for each job.');
      return;
    }
    setError('');
    setSubmitted({ resume: resumeText, results: rankJobs(resumeText, jobs) });
  }

  function updateJob(id: string, text: string) {
    setJobs(current => current.map(job => job.id === id ? { ...job, description: text } : job));
    setSubmitted(null);
    setError('');
  }

  return (
    <details className={panel}>
      <summary className="cursor-pointer font-semibold text-gray-900">Compare several jobs</summary>
      <p className="text-sm text-gray-600">Rank two to five job descriptions by text similarity to the current resume.</p>
      {jobs.map((job, index) => (
        <label className="block text-sm font-medium text-gray-700 space-y-1" key={job.id}>
          Job description {index + 1}
          <textarea className={field} rows={3} maxLength={MAX_RESUME_MATCH_TEXT_LENGTH} value={job.description}
            onChange={event => updateJob(job.id, event.target.value)} />
        </label>
      ))}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={secondary} disabled={jobs.length >= 5}
          onClick={() => { setJobs(current => [...current, { id: String(current.length + 1), description: '' }]); setSubmitted(null); }}>
          Add another job
        </button>
        <button type="button" className={secondary} disabled={jobs.length <= 2}
          onClick={() => { setJobs(current => current.slice(0, -1)); setSubmitted(null); }}>
          Remove last job
        </button>
        <button type="button" className={primary} onClick={rank}>Rank jobs</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {submitted?.resume === resumeText && (
        <ol className="list-decimal pl-5 space-y-1 text-sm text-gray-700" aria-label="Job similarity ranking">
          {submitted.results.map(result => (
            <li key={result.id}>Job {result.id}: {result.similarityScore}% text similarity</li>
          ))}
        </ol>
      )}
    </details>
  );
}

function hasResumeEdits(text: string, savedProfile: string, profileLoaded: boolean, hasVersion: boolean) {
  if (!profileLoaded || text !== savedProfile) return true;
  // Clearing an existing version is an edit even when the profile is empty.
  return hasVersion && text === '';
}

function initialYaml(kept: { resume?: string; yaml?: string } | undefined, selection?: JobSelection) {
  return kept?.resume === undefined ? selection?.version?.rendercv_yaml ?? undefined : kept.yaml;
}

//= openspec/changes/improve-resume-workflows/specs/resume-workflows/spec.md#requirement-job-selection
//# ResumeGPT SHALL open owner-scoped opportunities by ID and let users retain, save or discard edits before switching.
function draftSelection(
  selection: JobSelection | undefined, selectedId: string | null, savedBookmarkVersionId: string | null, changed: boolean,
) {
  // A saved selection can change without editing text or changing an application link.
  const applicationChoice = Boolean(selection?.job.applicationId) && changed && selectedId !== null;
  const bookmarkChanged = Boolean(selection?.job.savedJobId) && selectedId !== savedBookmarkVersionId
    && (!selection?.explicitVersionId || changed);
  return { bookmarkChanged, versionId: applicationChoice || bookmarkChanged ? selectedId : undefined };
}

function ResumeWorkspace({ userId, selection }: Readonly<{ userId: string; selection?: JobSelection }>) {
  const job = selection?.job;
  const drafts = useContext(WorkspaceDrafts);
  const current = workspaceHref(job);
  const draftKey = current + (selection?.explicitVersionId ?? '');
  const [kept] = useState(() => drafts?.get(draftKey));
  const [roleProfile, setRoleProfile] = useState<string>();
  const [confirmedId, setConfirmedId] = useState(job?.confirmedId ?? null);
  const [yaml, setYaml] = useState(() => initialYaml(kept, selection));
  const [editorKey, setEditorKey] = useState(0);
  const [resumeText, setResumeText] = useState(kept?.resume ?? selection?.version?.resume_text ?? '');
  const [jobDescription, setJobDescription] = useState(kept?.description ?? job?.description ?? '');
  const [savedDescription, setSavedDescription] = useState(job?.description ?? '');
  const [savedBookmarkVersion, setSavedBookmarkVersion] = useState(job?.draftId ?? null);
  const [review, setReview] = useState(false);
  const [profileText, setProfileText] = useState('');
  const [profileError, setProfileError] = useState('');
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState('');
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(kept?.resume === undefined ? selection?.version?.id ?? null : null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [error, setError] = useState('');
  const resumeEditor = useRef<HTMLTextAreaElement>(null);
  const versions = useRef<HTMLElement>(null);
  const editResume = () => focusSection(resumeEditor.current ?? document.getElementById('rendercv-editor'));
  const [revision, setRevision] = useState(0);
  const edited = useRef(Boolean(selection?.version) || kept?.resume !== undefined);
  const resumeDirty = !selectedVersionId && (revision > 0 || kept?.resume !== undefined)
    && (yaml !== undefined || hasResumeEdits(resumeText, profileText, profileLoaded, Boolean(selection?.version ?? job?.draftId)));
  const selectionChanged = revision > 0 || kept?.versionId !== undefined;
  const { bookmarkChanged, versionId } = draftSelection(selection, selectedVersionId, savedBookmarkVersion, selectionChanged);
  const jobDirty = jobDescription !== savedDescription || bookmarkChanged;

  useRememberDraft(draftKey, {
    resumeText, resumeDirty, yaml, jobDescription, savedDescription, versionId,
  });

  useEffect(() => {
    let active = true;
    async function loadProfile() {
      try {
        const savedText = await loadProfileResume(userId);
        if (!active) return;
        const text = savedText.slice(0, MAX_RESUME_MATCH_TEXT_LENGTH);
        setProfileText(savedText);
        setProfileLoaded(true);
        if (!edited.current) setResumeText(text);
      } catch {
        if (active) setProfileError('Could not load your profile resume. You can paste text instead.');
      }
    }
    void loadProfile();
    return () => { active = false; };
  }, [userId]);

  function updateResume(text: string, versionId: string | null = null, source?: string, fromEditor = false) {
    if (!fromEditor) setEditorKey(key => key + 1);
    setYaml(source);
    edited.current = true;
    setRevision(value => value + 1);
    setResumeText(text);
    setSelectedVersionId(versionId);
    if (versionId || source !== undefined) setRoleProfile(undefined);
    setProfileMessage('');
    if (text !== resumeText) setAnalysis(null);
    setError('');
  }

  //= openspec/changes/connect-profile-resume/specs/profile-resume/spec.md#requirement-resume-workspace-connection
  //# The system SHALL link ResumeGPT to profile resume settings and allow an explicit save of the workspace draft as the canonical profile resume without modifying saved resume versions.
  async function saveAsProfile() {
    const text = resumeText;
    setProfileSaving(true);
    setProfileMessage('');
    setProfileError('');
    try {
      await saveProfileResume(userId, text);
      void recordUsage('profile.resume');
      setProfileText(text);
      setProfileMessage('Profile resume saved.');
    } catch {
      setProfileError('Could not save your profile resume. Your draft is unchanged.');
    } finally {
      setProfileSaving(false);
    }
  }

  function useEvidence(text: string, role?: string) {
    if (yaml !== undefined && !window.confirm('Replace your RenderCV draft with plain text?')) return;
    updateResume(text);
    setRoleProfile(role);
    if (jobDescription.trim() && text.trim()) setAnalysis(analyzeResume(text,jobDescription));
  }

  function updateJob(text: string) {
    setJobDescription(text);
    setAnalysis(null);
    setError('');
  }

  function analyze() {
    if (!resumeText.trim() || !jobDescription.trim()) {
      setError('Enter both a resume and job description.');
      return;
    }
    if (resumeText.length > MAX_RESUME_MATCH_TEXT_LENGTH || jobDescription.length > MAX_RESUME_MATCH_TEXT_LENGTH) {
      setError('Each text must be 20,000 characters or fewer.');
      return;
    }
    setAnalysis(analyzeResume(resumeText, jobDescription));
    void recordUsage('resumegpt.analyze');
    setError('');
  }

  //= openspec/changes/integrate-resumegpt/specs/resume-analysis/spec.md#requirement-resume-analysis-workspace
  //# The system SHALL provide an authenticated ResumeGPT workspace that accepts resume and job description text, displays the analysis, and offers optional user-initiated evidence-based tailoring guidance.
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2">
        <h1 className="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">ResumeGPT</h1>
        <div className="col-span-full row-start-2 min-w-0 sm:col-span-1">
          {job ? <div className="mt-1 flex flex-wrap items-center gap-x-3">
            <h2 className="text-base font-medium text-gray-700 wrap-anywhere">{job.title} · {job.company}</h2>
            <Link to={job.applicationId ? '/dashboard' : '/saved-jobs'} className="text-sm text-[#861F41] hover:underline">
              {job.applicationId ? 'Back to dashboard' : 'Back to saved jobs'}
            </Link>
          </div> : <p className="mt-1 text-sm text-gray-600">Compare your resume with a job description and see which skills match.</p>}
        </div>
        <div className="col-span-full mt-3 flex flex-wrap items-center justify-end gap-2 sm:col-span-1 sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:mt-0">
          <button type="button" aria-label="Saved versions"
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            onClick={() => focusSection(versions.current)}>
            <Layers aria-hidden="true" className="size-4" /> <span className="hidden sm:inline">Saved versions</span><span className="sm:hidden">Versions</span>
          </button>
          {drafts && <JobPicker current={current} userId={userId} dirty={resumeDirty || jobDirty}
            discard={() => drafts.delete(draftKey)} review={() => {
              setReview(true);
              focusSection(resumeDirty ? versions.current : document.getElementById('job-description'));
            }} />}
        </div>
      </header>

      {job && <Panel title="Employer history and posting context"><EmployerContext owner={userId} job={job}/></Panel>}
      {kept && (resumeDirty || jobDirty) && <p className="text-sm text-gray-600">Unsaved edits restored for this workspace.</p>}
      <section className="rounded-xl border border-gray-200 bg-white shadow-sm" aria-label="Resume and job description">
        <div className="grid gap-5 p-4 sm:p-6 md:grid-cols-2 md:gap-6">
          <div className="min-w-0 space-y-2">
            <RenderCvEditor key={editorKey} owner={userId} source={yaml} text={resumeText}
              change={(text, id, source) => updateResume(text, id, source, true)} />
            {yaml === undefined && <>
            <TextEditor inputRef={resumeEditor} id="resume-text" label="Resume text" value={resumeText}
              placeholder="Paste your resume or load a saved version" onChange={updateResume} />
            <ResumeImport key={revision} onReplace={text => { if (text !== resumeText) updateResume(text); }} />
            <div className="flex flex-wrap items-center gap-x-4 text-sm">
              {profileText && resumeText !== profileText && (
                <button type="button" className={textAction} onClick={() => updateResume(profileText.slice(0, MAX_RESUME_MATCH_TEXT_LENGTH))}>
                  Use profile resume
                </button>
              )}
              {profileLoaded && profileText && resumeText === profileText
                ? <span className="text-gray-600">Matches profile</span>
                : <button type="button" className={`${textAction} disabled:opacity-50`}
                  disabled={!profileLoaded || profileSaving || !resumeText.trim()}
                  onClick={() => void saveAsProfile()}>Save as profile resume</button>}
              <a href="/profile#resume-settings" className="py-2 text-gray-600 underline underline-offset-4">Manage profile resume</a>
            </div>
            </>}
            {profileError && <output className="block text-sm text-gray-600">{profileError}</output>}
            {profileMessage && <output className="block text-sm text-green-700">{profileMessage}</output>}
          </div>
          <div className="min-w-0 space-y-3">
            <TextEditor id="job-description" label="Job description" value={jobDescription}
              placeholder="Paste the job responsibilities, skills and requirements" onChange={updateJob} />
            {review && jobDirty && <p className="text-sm text-gray-600">
              {job ? 'Save your job changes below before switching.' : 'Freeform descriptions can only be kept for this session.'}
            </p>}
            {job && <OpportunityActions confirmedId={confirmedId} job={job} userId={userId} description={jobDescription} versionId={selectedVersionId}
              onSaved={(text, id) => { setSavedDescription(text); setSavedBookmarkVersion(id); }} onConfirmed={setConfirmedId} />}
          </div>
        </div>
        <div className="flex flex-col gap-3 rounded-b-xl border-t border-gray-200 bg-gray-50 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="space-y-1">
            <p className="flex items-center gap-2 text-sm text-gray-600">
              <ShieldCheck className="size-4 shrink-0" aria-hidden="true" /> Text comparison runs locally.
            </p>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          </div>
          <button type="button" className={`${primary} inline-flex min-h-11 items-center justify-center gap-2`} onClick={analyze}>
            <ChartColumn aria-hidden="true" className="size-4" /> Analyze match
          </button>
        </div>
      </section>

      {analysis && <AnalysisResults analysis={analysis} onEdit={editResume} />}
      <Panel title="Career library and requirement evidence">
        <CareerLibrary owner={userId} analysis={analysis} resume={resumeText} job={jobDescription} role={roleProfile} dirty={resumeDirty} replace={useEvidence}/>
      </Panel>
      {review && resumeDirty && <p className="text-sm text-gray-600">Save your draft as a named version before switching jobs.</p>}
      <ResumeVersions onFileConfirmed={setConfirmedId} yaml={yaml} job={job} roleProfile={roleProfile} ref={versions} userId={userId} resumeText={resumeText} selectedVersionId={selectedVersionId}
        jobDescription={jobDescription} targetApplicationId={job?.applicationId} confirmedId={confirmedId} dirty={resumeDirty}
        onSelect={updateResume} onEdit={editResume} match={analysis} />
      <div className={analysis ? 'grid items-start gap-5 md:grid-cols-2' : undefined}>
        {analysis && <TailoringGuidance resumeText={resumeText} jobDescription={jobDescription} />}
        <ResumeSemantic resumeText={resumeText} jobDescription={jobDescription} />
      </div>
      <JobRanking resumeText={resumeText} />
    </div>
  );
}

//= openspec/changes/animate-workspace-loading/specs/workspace-loading/spec.md#requirement-workspace-startup
//# JobGPT and ResumeGPT SHALL show a loading label immediately and the curious owl after 250 ms while opening.
export function ResumeGPT({ selection }: Readonly<{ selection?: JobSelection }>) {
  const { user, loading } = useAuth();
  if (loading) return <OwlfferLoader mood="curious" message="Loading resume workspace…" />;
  if (!user) return <p>Sign in to use ResumeGPT.</p>;
  return <ResumeWorkspace key={user.id} userId={user.id} selection={selection} />;
}
