-- Candidate schema for the privacy suite. No automatic deployment.
CREATE UNIQUE INDEX IF NOT EXISTS applications_owner_identity
ON public.applications (user_id, id);

CREATE TABLE IF NOT EXISTS public.referral_contacts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users ON DELETE CASCADE,
    employer text NOT NULL CHECK (btrim(employer) <> ''),
    channel text NOT NULL CHECK (btrim(channel) <> ''),
    contact_value text NOT NULL CHECK (btrim(contact_value) <> ''),
    notes text,
    UNIQUE (user_id, id),
    UNIQUE (user_id, employer, channel, contact_value)
);

--= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-write-isolation
--# The database SHALL reject forged owners and cross-account links and prevent unauthorized writes.
--= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-session-and-deletion
--# The manager SHALL clear session data on exit and remove only the confirmed contact and its linked requests.
CREATE TABLE IF NOT EXISTS public.referral_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users ON DELETE CASCADE,
    contact_id uuid NOT NULL,
    application_id bigint,
    stage text NOT NULL DEFAULT 'draft',
    FOREIGN KEY (user_id, contact_id) REFERENCES public.referral_contacts (user_id, id) ON DELETE CASCADE,
    FOREIGN KEY (user_id, application_id) REFERENCES public.applications (user_id, id)
);

--= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-read-isolation
--# Only the owner SHALL see stored contacts and requests, including search results and counts.
ALTER TABLE public.referral_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.referral_contacts, public.referral_requests FROM PUBLIC, anon, authenticated;
-- Keep generated identifiers server-only on write. Supplying a known ID must
-- never reveal another owner's record via a unique constraint error.
GRANT SELECT, DELETE ON public.referral_contacts, public.referral_requests TO authenticated;
GRANT INSERT (user_id, employer, channel, contact_value, notes),
      UPDATE (employer, channel, contact_value, notes) ON public.referral_contacts TO authenticated;
GRANT INSERT (user_id, contact_id, application_id, stage),
      UPDATE (contact_id, application_id, stage) ON public.referral_requests TO authenticated;

DROP POLICY IF EXISTS own_contacts ON public.referral_contacts;
CREATE POLICY own_contacts ON public.referral_contacts FOR ALL TO authenticated
    USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS own_requests ON public.referral_requests;
CREATE POLICY own_requests ON public.referral_requests FOR ALL TO authenticated
    USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
