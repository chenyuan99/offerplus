import { supabase } from '../lib/supabase';
import { extractCompanyNameFromUrl } from '../utils/companyLogo';
import type { ApplicationOption, Contact, Directory, ReferralRequest, RequestPatch } from './types';

const contactFields = 'id,employer,channel,contact_value,notes';
const requestFields = 'id,contact_id,stage,application_id,follow_up_on,created_at,updated_at';

async function readPages<T>(read: (start: number, end: number) =>
  PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const result: T[] = [];
  const size = 500;
  for (;;) {
    const { data, error } = await read(result.length, result.length + size - 1);
    if (error || !data) throw new Error('Could not load referrals');
    result.push(...data);
    if (data.length < size) return result;
  }
}

type Role = ApplicationOption & { company_link: string | null };

export async function loadDirectory(owner: string): Promise<Directory> {
  const [contacts, requests, roles] = await Promise.all([
    readPages<Contact>((start, end) => supabase.from('referral_contacts')
      .select(contactFields).eq('user_id', owner).order('employer').order('id').range(start, end)),
    readPages<ReferralRequest>((start, end) => supabase.from('referral_requests')
      .select(requestFields).eq('user_id', owner).order('created_at', { ascending: false })
      .order('id').range(start, end)),
    readPages<Role>((start, end) => supabase.from('applications')
      .select('id,company_name,job_title,company_link').eq('user_id', owner)
      .is('deleted_at', null).order('id', { ascending: false }).range(start, end)),
  ]);
  const applications = roles.map(role => ({
    id: role.id,
    company_name: role.company_name?.trim() || extractCompanyNameFromUrl(role.company_link ?? '').trim(),
    job_title: role.job_title || 'Untitled role',
  }));
  return { contacts, requests, applications };
}

export async function saveContact(owner: string, fields: Omit<Contact, 'id'>, id?: string) {
  const table = supabase.from('referral_contacts');
  const write = id
    ? table.update(fields).eq('id', id).eq('user_id', owner)
    : table.insert({ ...fields, user_id: owner });
  const { data, error } = await write.select(contactFields).single();
  if (error || !data) throw new Error('Could not save contact');
  return data as Contact;
}

export async function createDraft(owner: string, contactId: string, applicationId: number | null) {
  const { data, error } = await supabase.from('referral_requests')
    .insert({ user_id: owner, contact_id: contactId, application_id: applicationId, stage: 'draft' })
    .select(requestFields).single();
  if (error || !data) throw new Error('Could not create draft');
  return data as ReferralRequest;
}

export async function updateRequest(owner: string, id: string, patch: RequestPatch) {
  const { data, error } = await supabase.from('referral_requests').update(patch)
    .eq('id', id).eq('user_id', owner).select(requestFields).single();
  if (error || !data) throw new Error('Could not update request');
  return data as ReferralRequest;
}

export async function removeRecord(owner: string, table: 'referral_requests' | 'referral_contacts', id: string) {
  const { error, data } = await supabase.from(table).delete().eq('id', id)
    .eq('user_id', owner).select('id').single();
  if (error || !data) throw new Error('Could not delete record');
}
