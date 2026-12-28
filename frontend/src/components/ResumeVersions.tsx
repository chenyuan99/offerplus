import { PanelWorkspace } from './PanelWorkspace';
import { Export } from '../career/Export';
import { Timeline } from '../career/History';
import { Panel } from '../career/ui';
import type { Opportunity } from '../services/resumeOpportunity';
import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { VersionReview } from './VersionReview';
import { recommendVersion } from '../services/resumeOpportunity';
import {
  deleteResumeVersion,
  linkResumeVersion,
  loadSavedResumes,
  MAX_RESUME_VERSION_LENGTH,
  MAX_RESUME_VERSION_NAME_LENGTH,
  saveResumeVersion,
  type MatchSummary,
  type SavedResumeData,
  type ResumeVersion,
} from '../services/resumeVersions';

function panelClient(job?: Opportunity) {
  const runtime = (globalThis as typeof globalThis & { chrome?: { runtime?: { connect?: unknown } } }).chrome?.runtime;
  const params = new URLSearchParams(location.search);
  const id = params.get('panel');
  if (!job || !runtime?.connect || !id || !/^[a-p]{32}$/.test(id) ||
    params.get('applicationId') !== (job.applicationId?.toString() ?? null) ||
    params.get('savedJobId') !== job.savedJobId) return;
  const allowed = (import.meta.env.NEXT_PUBLIC_CHROME_REDIRECTS ?? '').split(',').map((s: string) => s.trim());
  if (allowed.includes('https://' + id + '.chromiumapp.org/offerplus')) return id;
}

interface ResumeVersionsProps {
  ref?: React.Ref<HTMLElement>;
  userId: string;
  resumeText: string;
  selectedVersionId: string | null;
  yaml?: string;
  onSelect: (text: string, id: string | null, yaml?: string) => void;
  onEdit?: () => void;
  match?: MatchSummary | null;
  jobDescription?: string;
  dirty?: boolean;
  job?: Opportunity;
  roleProfile?: string;
  onFileConfirmed?: (id: string) => void;
  confirmedId?: string | null;
  targetApplicationId?: number | null;
}

const EMPTY_DATA: SavedResumeData = { versions: [], applications: [], links: [] };
const fieldClass = 'w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-amber-600 focus:outline-hidden focus:ring-2 focus:ring-amber-200';
const buttonClass = 'rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50';

//= openspec/changes/integrate-resumegpt/specs/resume-analysis/spec.md#requirement-user-owned-resume-versions
//# The system SHALL let authenticated users create and select named resume text versions and associate a version and similarity result with their own application without exposing another user's data.
export function ResumeVersions(props: Readonly<ResumeVersionsProps>) {
  return <ResumeVersionsPanel key={props.userId} {...props} />;
}

function ResumeVersionsPanel({
  ref, userId, resumeText, yaml, selectedVersionId, onSelect, onEdit, match, jobDescription = '', targetApplicationId, confirmedId, onFileConfirmed, dirty, job, roleProfile,
}: Readonly<ResumeVersionsProps>) {
  const client = panelClient(job);
  const [keptDrafts, setKeptDrafts] = useState<{ text: string; yaml?: string }[]>([]);
  const [inspection, setInspection] = useState<{event:string}>();
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState(EMPTY_DATA);
  const [name, setName] = useState('');
  const [applicationId, setApplicationId] = useState(targetApplicationId?.toString() ?? '');
  const description = useDeferredValue(jobDescription);
  const best = useMemo(() => recommendVersion(data.versions, description), [data.versions, description]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const draft = useRef({ text: resumeText, versionId: selectedVersionId, yaml });

  useLayoutEffect(() => {
    draft.current = { text: resumeText, versionId: selectedVersionId, yaml };
  }, [resumeText, selectedVersionId, yaml]);

  useEffect(() => {
    let active = true;
    void loadSavedResumes(userId).then(result => {
      if (active) setData(result);
    }).catch(() => {
      if (active) setError('Could not load saved resume versions. Please reload to try again.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [userId]);

  const current = data.versions.find(version => version.id === selectedVersionId);
  const currentSnapshot = current?.resume_text === resumeText && (current.rendercv_yaml ?? undefined) === yaml;
  const existingLink = data.links.find(link => String(link.application_id) === applicationId);
  const linkedVersion = data.versions.find(version => version.id === existingLink?.resume_version_id);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update resume versions.');
    } finally {
      setBusy(false);
    }
  }

  function select(text: string, id: string | null, source?: string | null) {
    if (source == null) onSelect(text, id);
    else onSelect(text, id, source);
  }

  async function save() {
    await run(async () => {
      const version = await saveResumeVersion(userId, name, resumeText, roleProfile, yaml);
      setData(previous => ({ ...previous, versions: [version, ...previous.versions] }));
      setName('');
      if (draft.current.text === resumeText && draft.current.yaml === yaml && draft.current.versionId === selectedVersionId) {
        select(version.resume_text, version.id, version.rendercv_yaml);
      }
      setNotice('Resume version saved.');
    });
  }

  async function remove(versionId: string) {
    if (!window.confirm('Delete this saved version? Its application links will be removed; applications will remain.')) return;
    await run(async () => {
      await deleteResumeVersion(userId, versionId);
      setData(previous => ({
        ...previous,
        versions: previous.versions.filter(version => version.id !== versionId),
        links: previous.links.filter(link => link.resume_version_id !== versionId),
      }));
      if (draft.current.versionId === versionId) select(draft.current.text, null, draft.current.yaml);
      setNotice('Resume version deleted.');
    });
  }

  async function linkApplication() {
    if (!currentSnapshot || !applicationId) return;
    await run(async () => {
      const link = await linkResumeVersion(userId, Number(applicationId), current.id, resumeText, match);
      setData(previous => ({
        ...previous,
        links: [...previous.links.filter(item => item.application_id !== link.application_id), link],
      }));
      setNotice('Resume version linked to application.');
    });
  }

  function loadVersion(version: ResumeVersion, copy = false) {
    if (dirty && (version.resume_text !== resumeText || (version.rendercv_yaml ?? undefined) !== yaml)) {
      if (!window.confirm(client ? 'Keep these unsaved edits in this tab and switch versions?' : 'Replace your unsaved resume edits?')) return;
      if (client) setKeptDrafts(prior => [...prior, { text: resumeText, yaml }]);
    }
    select(version.resume_text, copy ? null : version.id, version.rendercv_yaml);
    if (copy) onEdit?.();
  }

  const locked = loading || busy;
  const scoreNotice = match
    ? 'Saves this version with the current comparison scores.'
    : 'Saves this version without comparison scores.';
  return (
    <section ref={ref} tabIndex={-1} aria-label="Resume versions"
      className="scroll-mt-20 space-y-4 rounded-xl border border-gray-200 bg-white p-5 focus-visible:outline-[#861F41]">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-gray-900">Resume versions</h2>
          {onEdit && <button type="button" className="py-1 text-sm font-medium text-[#861F41] hover:underline" onClick={onEdit}>
            Back to editor
          </button>}
        </div>
        <p className="mt-1 text-sm text-gray-600">Save a named snapshot of your resume text, then use it for future job comparisons.</p>
      </div>
      {client && job && !loading && <PanelWorkspace inspect={setInspection} client={client} job={job} owner={userId} text={resumeText}
        yaml={yaml} selected={currentSnapshot ? current : undefined} description={jobDescription}
        linked={existingLink?.resume_version_id ?? null} versions={data.versions} confirmation={confirmedId} revision={revision} />}
      {keptDrafts.length > 0 && <button type="button" className={buttonClass} onClick={() => {
        const last = keptDrafts[keptDrafts.length - 1];
        setKeptDrafts(previous => [...previous.slice(0, -1), ...(dirty ? [{ text: resumeText, yaml }] : [])]);
        select(last.text, null, last.yaml);
      }}>Restore unsaved draft ({keptDrafts.length})</button>}
      {loading && <output className="block text-sm text-gray-600">Loading resume versions…</output>}
      {best && description === jobDescription && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="wrap-anywhere">Closest saved version <strong>{best.version.name}</strong> · {best.score}% text similarity</span>
          {best.version.id === selectedVersionId ? <span>Selected</span> :
            <button className={buttonClass} disabled={locked} type="button"
              onClick={() => loadVersion(best.version)}>Use recommended version</button>}
        </div>
      )}
      {job?.applicationId ? <Panel triggerId="resume-history" title="Submission history and exports">
        <Timeline owner={userId} application={job.applicationId} draft={resumeText}
          recording={{ inspection, confirmedId, onFileConfirmed: onFileConfirmed && ((id) => {
            setRevision(value => value + 1);
            onFileConfirmed(id);
          }), owner: userId, job: { ...job, description: jobDescription }, draft: resumeText, version: currentSnapshot ? current : undefined }} />
        {!currentSnapshot && <p>Select or save a version to export or record a past event.</p>}
      </Panel> : current && currentSnapshot && <Panel title="Preview and export"><Export key={current.id} version={current} owner={userId}/></Panel>}
      <VersionReview yaml={yaml} data={data} draft={resumeText} applicationId={targetApplicationId}
        confirmedId={confirmedId} disabled={locked} restore={version => loadVersion(version, true)} />
      {notice && <output className="block text-sm text-green-700">{notice}</output>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className={targetApplicationId === null ? 'grid gap-5 md:grid-cols-2' : 'grid gap-5 lg:grid-cols-3'}>
        <div className="min-w-0 space-y-2">
          <label htmlFor="saved-resume-version" className="block text-sm font-medium text-gray-700">Load a saved resume</label>
          <select id="saved-resume-version" className={fieldClass} disabled={locked || data.versions.length === 0}
            value={selectedVersionId ?? ''} onChange={event => {
              const version = data.versions.find(item => item.id === event.target.value);
              if (version) loadVersion(version);
              else select(resumeText, null, yaml);
            }}>
            <option value="">Current editable resume text</option>
            {data.versions.map(version => <option key={version.id} value={version.id}>{version.name}</option>)}
          </select>
          {current && (
            <button type="button" className={buttonClass} disabled={locked}
              onClick={() => { void remove(current.id); }}>Delete selected version</button>
          )}
        </div>
        <div className="min-w-0 space-y-2">
          <label htmlFor="resume-version-name" className="block text-sm font-medium text-gray-700">New version name</label>
          <div className="min-w-0 space-y-2">
            <input id="resume-version-name" className={fieldClass} disabled={locked}
              placeholder="e.g. Backend engineer"
              value={name} maxLength={MAX_RESUME_VERSION_NAME_LENGTH} onChange={event => setName(event.target.value)} />
            <button type="button" className={buttonClass}
              disabled={locked || !name.trim() || !resumeText.trim() || resumeText.length > MAX_RESUME_VERSION_LENGTH}
              onClick={() => { void save(); }}>{yaml === undefined ? 'Save current text' : 'Save RenderCV version'}</button>
          </div>
          {resumeText.length > MAX_RESUME_VERSION_LENGTH && (
            <p className="text-sm text-gray-600">Saved versions can contain at most 20,000 characters.</p>
          )}
        </div>
        {targetApplicationId !== null && <div className="min-w-0 space-y-2">
          <label htmlFor="resume-version-application" className="block text-sm font-medium text-gray-700">Link to an application</label>
          <select id="resume-version-application" className={fieldClass} disabled={locked || Boolean(targetApplicationId) || data.applications.length === 0}
            value={applicationId} onChange={event => setApplicationId(event.target.value)}>
            <option value="">Select an existing application</option>
            {data.applications.map(application => (
              <option key={application.id} value={application.id}>{application.company_name} — {application.job_title}</option>
            ))}
          </select>
          {existingLink && (
            <p className="text-sm text-gray-600">
              Linked to application · {linkedVersion?.name ?? 'a saved resume'}.
              {existingLink.similarity_score !== null && existingLink.keyword_coverage !== null &&
                <> Similarity: {existingLink.similarity_score}%. Keyword coverage: {existingLink.keyword_coverage}%.</>}
            </p>
          )}
          <p className="text-sm text-gray-600">
            {currentSnapshot ? scoreNotice : 'Select or save a resume version before linking it.'}
          </p>
          <button type="button" className={buttonClass}
            disabled={locked || !currentSnapshot || !applicationId}
            onClick={() => { void linkApplication(); }}>
            {existingLink ? 'Update application link' : 'Link selected version'}
          </button>
        </div>}
      </div>
    </section>
  );
}
