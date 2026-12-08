import { supabase } from '../lib/supabase';
import { MAX_RESUME_MATCH_TEXT_LENGTH } from '../../../supabase/functions/_shared/resume-match.ts';

//= openspec/changes/connect-profile-resume/specs/profile-resume/spec.md#requirement-shared-profile-resume-editing
//# The system SHALL allow an authenticated user to read and explicitly save their own canonical profile resume text from Profile settings.
export async function loadProfileResume(userId: string): Promise<string> {
  const { data, error } = await supabase.from('profiles')
    .select('resume_text').eq('id', userId).maybeSingle();
  if (error) throw error;
  return typeof data?.resume_text === 'string' ? data.resume_text : '';
}

export async function saveProfileResume(userId: string, text: string): Promise<void> {
  if (text.length > MAX_RESUME_MATCH_TEXT_LENGTH) {
    throw new Error('Resume text must be 20,000 characters or fewer.');
  }
  const { error } = await supabase.from('profiles')
    .upsert(
      { id: userId, resume_text: text || null, resume_text_updated_at: new Date().toISOString() },
      { onConflict: 'id', defaultToNull: false },
    ).select('id').single();
  if (error) throw error;
}

//= openspec/changes/connect-profile-resume/specs/profile-resume/spec.md#requirement-explicit-local-import
//# The system SHALL allow plain text, Markdown and DOCX resume files to be imported locally into an editable profile draft without automatically saving or sending the file to an external service.
export async function importProfileResume(file: File): Promise<string> {
  if (/\.docx$/i.test(file.name)) {
    if (file.size > 5 * 1024 * 1024 || !file.size) throw new Error('Choose a non-empty DOCX file up to 5 MB.');
    const { importDocxInWorker } = await import('./resumeDocx');
    return importDocxInWorker(await file.arrayBuffer());
  }
  if (!/\.(txt|md|markdown)$/i.test(file.name)) {
    throw new Error('Choose a plain text, Markdown or DOCX file.');
  }
  if (file.size > MAX_RESUME_MATCH_TEXT_LENGTH * 4) {
    throw new Error('Resume text must be 20,000 characters or fewer.');
  }
  const text = await file.text();
  if (text.length > MAX_RESUME_MATCH_TEXT_LENGTH) {
    throw new Error('Resume text must be 20,000 characters or fewer.');
  }
  return text;
}
