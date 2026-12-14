export interface Contact {
  id: string;
  employer: string;
  channel: string;
  contact_value: string;
  notes: string | null;
}

export type Stage = 'draft' | 'requested' | 'referred' | 'applied' | 'interview';

export interface ReferralRequest {
  id: string;
  contact_id: string;
  stage: Stage;
  application_id: number | null;
  follow_up_on: string | null;
  created_at: string;
  updated_at: string;
}

export type RequestPatch = Partial<Pick<ReferralRequest, 'stage' | 'application_id' | 'follow_up_on'>>;
export type ApplicationOption = { id: number; company_name: string; job_title: string };
export type Directory = { contacts: Contact[]; requests: ReferralRequest[]; applications: ApplicationOption[] };

export function sameEmployer(a: string, b: string) {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}
