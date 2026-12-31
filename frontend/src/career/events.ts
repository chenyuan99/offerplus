import { validOriginal, maxOriginalBytes } from '../../../supabase/functions/_shared/submission';
import { supabase } from '../lib/supabase';
import type { ResumeVersion } from '../services/resumeVersions';
import type { Opportunity } from '../services/resumeOpportunity';

export interface HistoryRow {
  id: string;
  application_id: number;
  kind: 'employer' | 'recruiter';
  occurred_on: string | null;
  method: string;
  requisition: string | null;
  employer: string;
  role: string;
  description: string;
  version_id: string | null;
  version_name: string;
  role_profile: string | null;
  resume_text: string;
  file_name: string | null;
  checksum: string | null;
  correction: string | null;
  outcome: string | null;
  outcome_source: string | null;
  referred: boolean | null;
}
const columns =
  'id,application_id,kind,occurred_on,method,requisition,employer,role,description,version_id,version_name,role_profile,resume_text,file_name,checksum,correction,outcome,outcome_source,referred';
export async function history(owner: string, application: number): Promise<HistoryRow[]> {
  const { data, error } = await supabase
    .from('resume_events')
    .select(`user_id,${columns}`)
    .eq('user_id', owner)
    .eq('application_id', application)
    .order('occurred_on', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false });
  if (error || !data || data.some(row => row.user_id !== owner || row.application_id !== application)) {
    throw new Error('History unavailable.');
  }
  return data;
}

function hex(bytes: ArrayBuffer) {
  const digits = '0123456789abcdef';
  const data = new Uint8Array(bytes);
  let result = '';
  for (const b of data) result += digits[b >> 4] + digits[b & 15];
  return result;
}
export async function verifyOriginal(document: string, checksum: string) {
  const bytes = new Uint8Array((document.length - 2) / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = Number.parseInt(document.slice(2 + i * 2, 4 + i * 2), 16);
  if (!document.startsWith(String.raw`\x`) || hex(await crypto.subtle.digest('SHA-256', bytes)) !== checksum)
    throw new Error('File integrity check failed.');
  return new Blob([bytes], { type: 'application/octet-stream' });
}
export async function original(owner: string, row: Pick<HistoryRow, 'id' | 'checksum'>) {
  const { data, error } = await supabase
    .from('resume_events')
    .select('document')
    .eq('user_id', owner)
    .eq('id', row.id)
    .single();
  if (error || !data?.document || !row.checksum) throw new Error('Original unavailable.');
  return verifyOriginal(data.document, row.checksum);
}

export interface RecordFields {
  action_id: string;
  method: string;
  kind: string;
  occurred_on: string;
  requisition: string;
}
//= openspec/changes/connect-career-workflows/specs/career-workflows/spec.md#requirement-submission-history
//# Owners SHALL record separate dated recruiter and employer events with frozen context and optional private checksummed files.
export async function record(
  owner: string,
  job: Opportunity,
  version: ResumeVersion,
  fields: RecordFields,
  file?: File,
) {
  if (job.applicationId === null) throw new Error('Choose an application to record an event.');
  const event = {
    ...fields,
    user_id: owner,
    application_id: job.applicationId,
    employer: job.company,
    role: job.title,
    version_id: version.id,
    version_name: version.name,
    role_profile: version.role_profile ?? null,
    resume_text: version.resume_text,
    description: job.description,
    file_name: file?.name ?? null,
    document: await encodeAttachment(file),
  };
  const { error } = await supabase.from('resume_events').insert(event);
  if (error && error.code !== '23505') throw new Error('Unable to record event. Retry to check whether it was saved.');

  // A lost response can leave the action committed. Verify even a fresh insert before clearing the form.
  const { data, error: readError } = await supabase
    .from('resume_events')
    .select(`user_id,action_id,document,${columns}`)
    .eq('user_id', owner)
    .eq('application_id', job.applicationId)
    .eq('action_id', fields.action_id)
    .single();
  if (
    readError ||
    !data?.id ||
    data.user_id !== owner ||
    data.application_id !== job.applicationId ||
    data.action_id !== fields.action_id ||
    Object.keys(event).some((key) => !(key in data))
  )
    throw new Error('Could not verify the saved event. Keep your selections and retry.');

  await checkAttachment(data);
  return Object.entries(event).every(([key, value]) => data[key as keyof typeof event] === value)
    ? 'verified'
    : 'conflict';
}

async function encodeAttachment(file?: File) {
  if (!file) return null;
  if (!file.size || file.size > maxOriginalBytes || !/\.(pdf|docx)$/i.test(file.name))
    throw new Error('Choose a non-empty PDF or DOCX up to 5 MB.');
  const bytes = await file.arrayBuffer();
  if (!validOriginal(file.name, new Uint8Array(bytes))) throw new Error('Choose a valid PDF or DOCX.');
  return String.raw`\x` + hex(bytes);
}

async function checkAttachment(row: Pick<HistoryRow, 'file_name' | 'checksum'> & { document: string | null }) {
  if (row.document === null && row.file_name === null && row.checksum === null) return;
  if (!row.document || !row.file_name || !row.checksum) throw new Error('Could not verify the saved file. Retry.');
  await verifyOriginal(row.document, row.checksum);
}

type Changes = Partial<
  Pick<HistoryRow, 'correction' | 'method' | 'requisition' | 'occurred_on' | 'outcome' | 'outcome_source' | 'referred'>
>;
export async function amend(owner: string, id: string, changes?: Changes) {
  const table = supabase.from('resume_events');
  const write = changes ? table.update(changes) : table.delete();
  const { error } = await write.eq('id', id).eq('user_id', owner).select('id').single();
  if (error) throw new Error('Unable to update history.');
}

export type Outcome = Pick<
  HistoryRow,
  'application_id' | 'version_name' | 'role_profile' | 'outcome' | 'referred' | 'version_id'
>;
export function summarize(rows: Outcome[]) {
  const groups = new Map<string, Map<string, number>>();
  for (const row of rows) {
    if (!row.outcome) continue;
    const referral = row.referred ? 'With referral' : 'Without referral';
    const version = row.version_name + (row.version_id ? ' · ' + row.version_id.slice(0, 8) : ' · snapshot');
    for (const label of ['Version · ' + version, 'Profile · ' + (row.role_profile || 'Unassigned'), referral]) {
      const group = groups.get(label) ?? new Map<string, number>();
      group.set(row.outcome, (group.get(row.outcome) ?? 0) + 1);
      groups.set(label, group);
    }
  }
  return [...groups].map(([label, counts]) => ({
    label,
    counts: [...counts],
    n: [...counts.values()].reduce((a, b) => a + b, 0),
  }));
}
