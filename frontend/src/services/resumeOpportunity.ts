import { supabase } from '../lib/supabase';
import { applicationEmployer } from '../utils/companyLogo';
import { analyzeResume } from '../../../supabase/functions/_shared/resume-match.ts';
import type { ResumeVersion } from './resumeVersions';

export type Opportunity = ({ applicationId: number; savedJobId: null } | { applicationId: null; savedJobId: string }) & {
  company: string;
  title: string;
  description: string;
  draftId: string | null;
  confirmedId: string | null;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface JobSelection {
  job: Opportunity;
  version?: ResumeVersion;
  explicitVersionId?: string;
}

export type OpportunityTool = 'resumegpt' | 'jobgpt';
type Target = { applicationId: number } | { savedJobId: string };

// Only identifiers cross the navigation boundary. Each tool reloads the owner's data.
export function opportunityHref(tool: OpportunityTool, target: Target, versionId?: string) {
  const params = new URLSearchParams();
  if ('applicationId' in target) params.set('applicationId', String(target.applicationId));
  else params.set('savedJobId', target.savedJobId);
  if (versionId) params.set('versionId', versionId);
  return '/' + tool + '?' + params.toString();
}

export async function readVersion(userId: string, id: string): Promise<ResumeVersion> {
  if (!uuid.test(id)) throw new Error('Invalid version');
  const result = await supabase.from('resume_versions').select('id,name,resume_text,created_at,rendercv_yaml')
    .eq('user_id', userId).eq('id', id).single();
  if (result.error || !result.data) throw new Error('Version unavailable');
  return result.data;
}

async function readContext(userId: string, column: 'application_id' | 'saved_job_id', id: string | number) {
  const result = await supabase.from('resume_opportunities').select('description,draft_version_id')
    .eq('user_id', userId).eq(column, id).maybeSingle();
  if (result.error) throw result.error;
  return result.data;
}

async function loadBookmark(userId: string, id: string) {
  if (!uuid.test(id)) throw new Error('Invalid bookmark');
  const saved = await supabase.from('saved_jobs').select('company_name,job_title,application_id')
    .eq('user_id', userId).eq('id', id).single();
  if (saved.error || !saved.data) throw new Error('Bookmark unavailable');
  return saved.data;
}

async function inheritedContext(userId: string, applicationId: number) {
  const saved = await supabase.from('saved_jobs').select('id')
    .eq('user_id', userId).eq('application_id', applicationId).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (saved.error) throw saved.error;
  return saved.data ? readContext(userId, 'saved_job_id', saved.data.id) : null;
}

type VersionLink = { resume_version_id: string };
export function linkedVersion(link: VersionLink | VersionLink[] | null) {
  return (Array.isArray(link) ? link[0] : link)?.resume_version_id ?? null;
}

async function loadApplication(userId: string, applicationId: number): Promise<Opportunity> {
  if (!Number.isSafeInteger(applicationId) || applicationId < 1) throw new Error('Invalid application');
  const app = await supabase.from('applications')
    .select('company_name,company_link,job_title,resume_confirmations(resume_version_id),application_resume_versions(resume_version_id)')
    .eq('user_id', userId).eq('id', applicationId).is('deleted_at', null).single();
  if (app.error || !app.data) throw new Error('Application unavailable');
  const context = await readContext(userId, 'application_id', applicationId)
    ?? await inheritedContext(userId, applicationId);
  return {
    company: applicationEmployer(app.data), title: app.data.job_title, applicationId, savedJobId: null,
    description: context?.description ?? '',
    draftId: linkedVersion(app.data.application_resume_versions) ?? context?.draft_version_id ?? null,
    confirmedId: linkedVersion(app.data.resume_confirmations),
  };
}

//= openspec/changes/connect-resume-opportunities/specs/resume-opportunities/spec.md#requirement-opportunity-context
//# Each application and saved job SHALL open an owner-scoped ResumeGPT workspace with an explicitly saved job description.
export async function loadOpportunity(userId: string, params: URLSearchParams): Promise<Opportunity> {
  const ids = [...params.getAll('applicationId'), ...params.getAll('savedJobId')];
  if (ids.length !== 1 || params.getAll('versionId').length > 1) throw new Error('Specify one opportunity');
  const id = ids[0];
  if (params.has('applicationId')) {
    if (!/^[1-9]\d*$/.test(id)) throw new Error('Invalid application');
    return loadApplication(userId, Number(id));
  }
  const saved = await loadBookmark(userId, id);
  if (saved.application_id !== null) return loadApplication(userId, saved.application_id);
  const context = await readContext(userId, 'saved_job_id', id);
  return {
    company: saved.company_name, title: saved.job_title, applicationId: null, savedJobId: id,
    description: context?.description ?? '', draftId: context?.draft_version_id ?? null, confirmedId: null,
  };
}

export async function saveOpportunity(userId: string, job: Opportunity, description: string, versionId: string | null) {
  const key = job.applicationId ? 'application_id' : 'saved_job_id';
  const { error } = await supabase.from('resume_opportunities').upsert({
    user_id: userId, [key]: job.applicationId ?? job.savedJobId, description, draft_version_id: versionId,
  }, { onConflict: key }).select(key).single();
  if (error) throw error;
}

export async function setConfirmation(userId: string, applicationId: number, versionId: string | null) {
  const table = supabase.from('resume_confirmations');
  const query = versionId
    ? table.upsert({ user_id: userId, application_id: applicationId, resume_version_id: versionId }, { onConflict: 'application_id' })
    : table.delete().eq('user_id', userId).eq('application_id', applicationId);
  const { error } = await query.select('application_id').single();
  if (error) throw error;
}

//= openspec/changes/connect-resume-opportunities/specs/resume-opportunities/spec.md#requirement-version-advice
//# ResumeGPT SHALL recommend the most textually similar saved version locally without replacing the draft.
export function recommendVersion(versions: ResumeVersion[], description: string) {
  if (!description.trim()) return null;
  let best: { version: ResumeVersion; score: number } | null = null;
  for (const version of versions) {
    const score = analyzeResume(version.resume_text, description).similarityScore;
    if (score > (best?.score ?? 0)) best = { version, score };
  }
  return best;
}

export interface JobOption {
  href: string;
  label: string;
  detail: string;
}

export function workspaceHref(job?: Opportunity) {
  if (!job) return '/resumegpt';
  return opportunityHref('resumegpt', job.applicationId === null
    ? { savedJobId: job.savedJobId } : { applicationId: job.applicationId });
}

async function listPages(fetchPage: (start: number, end: number) => Promise<JobOption[]>) {
  const results: JobOption[] = [];
  const size = 250;
  for (;;) {
    const rows = await fetchPage(results.length, results.length + size - 1);
    results.push(...rows);
    if (rows.length < size) return results;
  }
}

export async function listOpportunities(userId: string): Promise<JobOption[]> {
  const [applications, saved] = await Promise.all([
    listPages(async (start, end) => {
      const { data, error } = await supabase.from('applications')
        .select('id,company_name,company_link,job_title,date_applied')
        .eq('user_id', userId).is('deleted_at', null)
        .order('date_applied', { ascending: false }).order('id').range(start, end);
      if (error || !data) throw new Error('Applications unavailable');
      return data.map(row => ({
        href: opportunityHref('resumegpt', { applicationId: row.id }),
        label: [row.job_title, applicationEmployer(row)].filter(Boolean).join(' · '),
        detail: `Application · ${row.date_applied} · #${row.id}`,
      }));
    }),
    listPages(async (start, end) => {
      const { data, error } = await supabase.from('saved_jobs')
        .select('id,company_name,job_title,created_at')
        .eq('user_id', userId).is('application_id', null)
        .order('created_at', { ascending: false }).order('id').range(start, end);
      if (error || !data) throw new Error('Saved jobs unavailable');
      return data.map(row => ({
        href: opportunityHref('resumegpt', { savedJobId: row.id }),
        label: [row.job_title, row.company_name].filter(Boolean).join(' · '),
        detail: `Saved job · ${row.created_at.slice(0, 10)} · ${row.id.slice(0, 8)}`,
      }));
    }),
  ]);
  return [...applications, ...saved];
}
