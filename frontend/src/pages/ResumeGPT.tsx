import { Owlffer } from '../components/Owlffer';
import { OwlfferLoader } from '../components/OwlfferLoader';
import { useEffect, useRef, useState } from 'react';
import {
  analyzeResume,
  MAX_RESUME_MATCH_TEXT_LENGTH,
  rankJobs,
} from '../../../supabase/functions/_shared/resume-match.ts';
import { useAuth } from '../hooks/useAuth';
import { supabase } from '../lib/supabase';
import { ResumeVersions } from '../components/ResumeVersions';
import { OpportunityActions } from '../components/OpportunityActions';
import type { JobSelection } from '../services/resumeOpportunity';
import { Link } from 'react-router-dom';
import { ResumeSemantic } from '../components/ResumeSemantic';
import { loadProfileResume, saveProfileResume } from '../services/profileResume';

type Analysis = ReturnType<typeof analyzeResume>;

const panel = 'rounded-lg border border-gray-200 bg-white p-5 shadow-sm space-y-4';
const field = 'w-full rounded-md border border-gray-300 p-3 text-sm text-gray-900 focus-visible:outline-2 focus-visible:outline-[#861F41]';
const primary = 'rounded-md bg-[#861F41] px-4 py-2 text-sm font-semibold text-white hover:bg-[#621531] disabled:opacity-50';
const secondary = 'rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50';

function KeywordList({ title, keywords }: Readonly<{ title: string; keywords: string[] }>) {
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-gray-900">{title} ({keywords.length})</h3>
      {keywords.length ? (
        <ul className="flex flex-wrap gap-2">
          {keywords.map(keyword => (
            <li key={keyword} className="rounded-md bg-gray-100 px-2 py-1 text-sm text-gray-700 break-all">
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
      <progress aria-label={label} value={value} max={100} className="w-full h-2 accent-[#861F41]" />
    </div>
  );
}

//= openspec/changes/integrate-owlffer-web/specs/website-mascot/spec.md#requirement-ai-feedback
//# JobGPT and ResumeGPT SHALL show the curious owl during generation and ResumeGPT SHALL show discovery alongside local match results.
function AnalysisResults({ analysis }: Readonly<{ analysis: Analysis }>) {
  return (
    <section className={panel} aria-label="Resume match results">
      <div className="flex items-center gap-2">
        <Owlffer mood="discovery" size={40} />
        <h2 className="text-lg font-semibold text-gray-900">Match analysis</h2>
      </div>
      <div className="grid sm:grid-cols-2 gap-6">
        <SimilarityMetric label="Text similarity" value={analysis.similarityScore} />
        <SimilarityMetric label="Job keyword coverage" value={analysis.keywordCoverage} />
      </div>
      <p className="text-sm text-gray-600">
        Text similarity compares term frequency in the two texts. Job keyword coverage measures
        the share of job keywords found in your resume. These scores are not hiring probabilities,
        ATS acceptance predictions, or proof of experience.
      </p>
      <KeywordList title="Matched keywords" keywords={analysis.matchedKeywords} />
      <KeywordList title="Missing keywords" keywords={analysis.missingKeywords} />
      <p className="text-sm text-gray-600">Only add missing skills if you actually have them.</p>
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

function ResumeWorkspace({ userId, selection }: Readonly<{ userId: string; selection?: JobSelection }>) {
  const job = selection?.job;
  const [resumeText, setResumeText] = useState(selection?.version?.resume_text ?? '');
  const [jobDescription, setJobDescription] = useState(job?.description ?? '');
  const [profileText, setProfileText] = useState('');
  const [profileError, setProfileError] = useState('');
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState('');
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(selection?.version?.id ?? null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [error, setError] = useState('');
  const revision = useRef(selection?.version ? 1 : 0);

  useEffect(() => {
    let active = true;
    async function loadProfile() {
      try {
        const savedText = await loadProfileResume(userId);
        if (!active) return;
        const text = savedText.slice(0, MAX_RESUME_MATCH_TEXT_LENGTH);
        setProfileText(savedText);
        setProfileLoaded(true);
        if (revision.current === 0) setResumeText(text);
      } catch {
        if (active) setProfileError('Could not load your profile resume. You can paste text instead.');
      }
    }
    void loadProfile();
    return () => { active = false; };
  }, [userId]);

  function updateResume(text: string, versionId: string | null = null) {
    revision.current += 1;
    setResumeText(text);
    setSelectedVersionId(versionId);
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
      setProfileText(text);
      setProfileMessage('Profile resume saved.');
    } catch {
      setProfileError('Could not save your profile resume. Your draft is unchanged.');
    } finally {
      setProfileSaving(false);
    }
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
    setError('');
  }

  //= openspec/changes/integrate-resumegpt/specs/resume-analysis/spec.md#requirement-resume-analysis-workspace
  //# The system SHALL provide an authenticated ResumeGPT workspace that accepts resume and job description text, displays the analysis, and offers optional user-initiated evidence-based tailoring guidance.
  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <header>
        <h1 className="text-3xl font-bold text-gray-900">ResumeGPT</h1>
        {job ? <div className="mt-2 flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-medium wrap-anywhere">{job.title} · {job.company}</h2>
          <Link to={job.applicationId ? '/dashboard' : '/saved-jobs'} className="text-sm underline">
            {job.applicationId ? 'Back to dashboard' : 'Back to saved jobs'}
          </Link>
        </div> : <p className="mt-1 text-gray-600">Compare your resume to a job description and identify relevant experience and skill gaps.</p>}
      </header>
      <section className={panel} aria-label="Resume and job description">
        <div className="flex flex-wrap gap-2 items-center">
          <h2 className="text-lg font-semibold text-gray-900 grow">Resume</h2>
          <a href="/profile#resume-settings" className="text-sm font-medium text-[#861F41] hover:underline">Manage profile resume</a>
          {profileText && (
            <button type="button" className={secondary} onClick={() => updateResume(profileText.slice(0, MAX_RESUME_MATCH_TEXT_LENGTH))}>Use profile resume</button>
          )}
        </div>
        {profileError && <output className="block text-sm text-gray-600">{profileError}</output>}
        <label className="block text-sm font-medium text-gray-700 space-y-1">
          <span>Resume text</span>
          <textarea className={field} rows={8} value={resumeText} maxLength={MAX_RESUME_MATCH_TEXT_LENGTH}
            onChange={event => updateResume(event.target.value)} placeholder="Paste your resume text" />
        </label>
        <div className="flex flex-wrap gap-3 items-center">
          <button type="button" className={secondary}
            disabled={!profileLoaded || profileSaving || !resumeText.trim() || resumeText === profileText}
            onClick={() => void saveAsProfile()}>Save as profile resume</button>
          {profileMessage && <output className="text-sm text-green-700">{profileMessage}</output>}
        </div>
        <p className="text-xs text-gray-500">Saving updates your base resume in Profile, not your saved job-specific versions.</p>
        <label className="block text-sm font-medium text-gray-700 space-y-1">
          <span>Job description</span>
          <textarea className={field} rows={8} value={jobDescription} maxLength={MAX_RESUME_MATCH_TEXT_LENGTH}
            onChange={event => updateJob(event.target.value)} placeholder="Paste the job description" />
        </label>
        <p className="text-xs text-gray-500">Each text is limited to 20,000 characters. Text comparison runs locally.</p>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button type="button" className={primary} onClick={analyze}>Analyze match</button>
        <ResumeVersions userId={userId} resumeText={resumeText} selectedVersionId={selectedVersionId}
          jobDescription={jobDescription} targetApplicationId={job?.applicationId}
          onSelect={updateResume} match={analysis} />
        {job && <OpportunityActions job={job} userId={userId} description={jobDescription} versionId={selectedVersionId} />}
      </section>
      {analysis && <>
        <AnalysisResults analysis={analysis} />
        <TailoringGuidance resumeText={resumeText} jobDescription={jobDescription} />
      </>}
      <ResumeSemantic resumeText={resumeText} jobDescription={jobDescription} />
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
