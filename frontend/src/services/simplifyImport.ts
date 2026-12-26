import { supabase } from '../lib/supabase';
import { applicationIdentity, MAX_IMPORT_ROWS } from '../utils/simplifyImport';
import type { ApplicationInsert } from '../types/supabase';

export async function previewOwner() {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw new Error('Sign in to import applications');
  return session.user.id;
}

async function verifyOwner(owner: string) {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) throw new Error('Sign in to import applications');
  if (user.id !== owner) throw new Error('Your account changed. Please reopen the import.');
}

async function existingApplications(owner: string) {
  const seen = new Set<string>();
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error: readError } = await supabase
      .from('applications')
      .select('job_link, company_name, job_title, date_applied')
      .eq('user_id', owner)
      .order('id')
      .range(offset, offset + pageSize - 1);
    if (readError || !data) throw new Error('Could not check existing applications. Please retry.');
    for (const app of data) seen.add(applicationIdentity(app));
    if (data.length < pageSize) break;
  }
  return seen;
}

//= openspec/changes/import-from-simplify/specs/application-import/spec.md#requirement-preserve-ownership-and-existing-applications
//# The system SHALL assign all imported records to the authenticated user, ignore CSV ownership fields, recheck the session before writing, and skip duplicates within the CSV and the current user's existing records without updating them.
export async function importSimplifyApplications(records: ApplicationInsert[], owner: string) {
  if (!records.length || records.length > MAX_IMPORT_ROWS)
    throw new Error('Choose between 1 and 2,000 applications');
  await verifyOwner(owner);
  const seen = await existingApplications(owner);
  const pending = records.filter((app) => {
    const key = applicationIdentity(app);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  await verifyOwner(owner);
  if (pending.length) {
    const { error: insertError } = await supabase.from('applications').insert(
      pending.map((app) => ({
        user_id: owner,
        job_title: app.job_title,
        company_name: app.company_name,
        job_link: app.job_link,
        company_link: app.company_link,
        status: app.status,
        date_applied: app.date_applied,
        notes: app.notes,
      })),
    );
    if (insertError) throw new Error('Import failed. Retry to check for applications already saved.');
  }
  return { inserted: pending.length, skipped: records.length - pending.length };
}
