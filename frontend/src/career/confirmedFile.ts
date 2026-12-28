import { supabase } from '../lib/supabase';
import { original, type HistoryRow } from './events';

type Pointer = { event_id: string | null; confirmed_file_event: string | null; resume_version_id: string };
const unavailable = 'Could not verify the confirmed file. Review the history and retry.';

async function pointer(owner: string, application: number): Promise<Pointer | null> {
  const { data, error } = await supabase
    .from('resume_confirmations')
    .select('event_id,confirmed_file_event,resume_version_id')
    .eq('user_id', owner)
    .eq('application_id', application)
    .maybeSingle();
  if (error) throw new Error(unavailable);
  return data;
}

export async function confirmedFile(owner: string, application: number) {
  const current = await pointer(owner, application);
  if (!current) return null;
  if (!current.event_id || current.confirmed_file_event !== current.event_id)
    return { id: null, versionId: current.resume_version_id, date: null, name: null, checksum: null };
  const { data, error } = await supabase
    .from('resume_events')
    .select('id,kind,version_id,checksum,file_name,occurred_on,version_name')
    .eq('user_id', owner)
    .eq('application_id', application)
    .eq('id', current.event_id)
    .single();
  if (
    error ||
    data?.id !== current.event_id ||
    data.kind !== 'employer' ||
    !data.file_name ||
    !data.occurred_on ||
    !data.version_name ||
    data.version_id !== current.resume_version_id ||
    !data.checksum
  )
    throw new Error(unavailable);
  await original(owner, data);
  return {
    date: data.occurred_on as string,
    name: data.version_name as string,
    id: current.event_id,
    versionId: current.resume_version_id,
    checksum: String(data.checksum),
  };
}

//= openspec/changes/add-job-side-panel/specs/job-side-panel/spec.md#requirement-confirmed-original
//# The workspace SHALL confirm only an explicitly chosen owned employer event with verified original bytes independently of version selection, linking and application tracking.
export async function confirmFile(owner: string, application: number, row: HistoryRow) {
  if (
    row.application_id !== application ||
    row.kind !== 'employer' ||
    !row.version_id ||
    !row.checksum ||
    !row.file_name ||
    !row.occurred_on
  )
    throw new Error(unavailable);
  const previous = await pointer(owner, application);
  await original(owner, row);
  if (
    !window.confirm(
      `Confirm you sent ${row.file_name} to ${row.employer} for ${row.role} on ${row.occurred_on}?\n${row.version_name} · Event ${row.id.slice(0, 8)} · SHA-256 ${row.checksum}\nThis replaces the prior confirmation. No file will be sent.`,
    )
  )
    return false;
  const { data, error } = await supabase.rpc('confirm_original_event', {
    p_owner: owner,
    p_application: application,
    p_event: row.id,
    p_version: row.version_id,
    p_checksum: row.checksum,
    p_previous: previous?.event_id ?? null,
  });
  if (error || data !== row.id) throw new Error(unavailable);
  const verified = await confirmedFile(owner, application);
  if (verified?.id !== row.id || verified.versionId !== row.version_id || verified.checksum !== row.checksum)
    throw new Error(unavailable);
  return true;
}
