import { supabase } from '../lib/supabase';

export const MAX_RESUME_VERSION_LENGTH = 20000;
export const MAX_RESUME_VERSION_NAME_LENGTH = 120;

export interface ResumeVersion {
  id: string;
  name: string;
  resume_text: string;
  rendercv_yaml?: string | null;
  created_at: string;
  role_profile?: string | null;
}

export interface MatchSummary {
  similarityScore: number;
  keywordCoverage: number;
}

export interface ApplicationResumeLink {
  application_id: number;
  resume_version_id: string;
  similarity_score: number | null;
  keyword_coverage: number | null;
  linked_at: string;
}

export interface ResumeApplication {
  id: number;
  job_title: string;
  company_name: string;
  date_applied: string;
  resume_confirmations?: { resume_version_id: string } | { resume_version_id: string }[] | null;
}

export interface SavedResumeData {
  versions: ResumeVersion[];
  applications: ResumeApplication[];
  links: ApplicationResumeLink[];
}

const VERSION_COLUMNS = 'id,name,resume_text,created_at,role_profile,rendercv_yaml';
const LINK_COLUMNS = 'application_id,resume_version_id,similarity_score,keyword_coverage,linked_at';

async function assertOwner(expectedUserId: string): Promise<void> {
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || user?.id !== expectedUserId) {
    throw new Error('Your session has changed. Sign in again to manage resume versions.');
  }
}

//= openspec/changes/integrate-resumegpt/specs/resume-analysis/spec.md#requirement-user-owned-resume-versions
//# The system SHALL let authenticated users create and select named resume text versions and associate a version and similarity result with their own application without exposing another user's data.
export async function loadSavedResumes(userId: string): Promise<SavedResumeData> {
  await assertOwner(userId);
  const [versions, applications, links] = await Promise.all([
    supabase.from('resume_versions')
      .select(VERSION_COLUMNS).eq('user_id', userId).is('archived_at', null)
      .order('created_at', { ascending: false }),
    supabase.from('applications')
      .select('id,job_title,company_name,date_applied,resume_confirmations(resume_version_id)').eq('user_id', userId).is('deleted_at', null)
      .order('date_applied', { ascending: false }),
    supabase.from('application_resume_versions')
      .select(LINK_COLUMNS).eq('user_id', userId),
  ]);
  if (versions.error || applications.error || links.error) {
    throw new Error('Could not load saved resumes or applications.');
  }
  await assertOwner(userId);
  return { versions: versions.data ?? [], applications: applications.data ?? [], links: links.data ?? [] };
}

//= openspec/changes/support-rendercv-yaml/specs/rendercv-workspace/spec.md#requirement-version-fidelity
//# ResumeGPT SHALL save owner-scoped YAML snapshots with readable matching text and restore and download the selected source without altering plain versions or submitted files.
export async function saveResumeVersion(userId: string, name: string, resumeText: string, roleProfile?: string, yaml?: string): Promise<ResumeVersion> {
  const cleanName = name.trim();
  if (!cleanName || cleanName.length > MAX_RESUME_VERSION_NAME_LENGTH) {
    throw new Error('Enter a version name of 1–120 characters.');
  }
  if (!resumeText.trim() || resumeText.length > MAX_RESUME_VERSION_LENGTH) {
    throw new Error('Resume text must contain 1–20,000 characters.');
  }
  await assertOwner(userId);
  const { data, error } = await supabase.from('resume_versions')
    .insert({ user_id: userId, name: cleanName, resume_text: resumeText, ...(yaml && { rendercv_yaml: yaml }), ...(roleProfile && { role_profile: roleProfile }) })
    .select(VERSION_COLUMNS).single();
  if (error || !data) throw new Error('Could not save the resume version.');
  await assertOwner(userId);
  return data;
}

export async function deleteResumeVersion(userId: string, versionId: string): Promise<void> {
  await assertOwner(userId);
  const { data, error } = await supabase.from('resume_versions')
    .delete().eq('user_id', userId).eq('id', versionId).select('id').single();
  if (error?.code === '23503') throw new Error('This version is referenced by a submission or referral. Keep it or remove that association first.');
  if (error || !data) throw new Error('Could not delete the resume version.');
  await assertOwner(userId);
}

function validateMatch(match?: MatchSummary | null): void {
  if (match && [match.similarityScore, match.keywordCoverage].some(
    score => !Number.isFinite(score) || score < 0 || score > 100
  )) {
    throw new Error('Similarity and coverage must be valid scores between 0 and 100.');
  }
}

export async function linkResumeVersion(
  userId: string,
  applicationId: number,
  versionId: string,
  resumeText: string,
  match?: MatchSummary | null,
): Promise<ApplicationResumeLink> {
  if (!Number.isSafeInteger(applicationId) || applicationId <= 0) {
    throw new Error('Select an application.');
  }
  validateMatch(match);
  await assertOwner(userId);
  const { data: version, error: versionError } = await supabase.from('resume_versions')
    .select('id,resume_text').eq('user_id', userId).eq('id', versionId).single();
  if (versionError || version?.resume_text !== resumeText) {
    throw new Error('Select the saved resume version again before linking.');
  }
  await assertOwner(userId);
  const { data, error } = await supabase.from('application_resume_versions').upsert({
    application_id: applicationId,
    user_id: userId,
    resume_version_id: versionId,
    similarity_score: match?.similarityScore ?? null,
    keyword_coverage: match?.keywordCoverage ?? null,
    linked_at: new Date().toISOString(),
  }, { onConflict: 'application_id' }).select(LINK_COLUMNS).single();
  if (error || !data) throw new Error('Could not link the resume version to this application.');
  await assertOwner(userId);
  return data;
}
