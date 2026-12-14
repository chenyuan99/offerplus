-- Private referral manager. The composite foreign keys enforce ownership even
-- when another user's contact or application identifier is known.
CREATE UNIQUE INDEX IF NOT EXISTS applications_owner_identity
ON public.applications (user_id, id);

CREATE TABLE IF NOT EXISTS public.referral_contacts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users ON DELETE CASCADE,
    employer text NOT NULL CHECK (btrim(employer) <> ''),
    channel text NOT NULL CHECK (btrim(channel) <> ''),
    contact_value text NOT NULL CHECK (btrim(contact_value) <> ''),
    notes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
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
    stage text NOT NULL DEFAULT 'draft'
        CHECK (stage IN ('draft', 'requested', 'referred', 'applied', 'interview')),
    follow_up_on date,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (user_id, contact_id) REFERENCES public.referral_contacts (user_id, id) ON DELETE CASCADE,
    FOREIGN KEY (user_id, application_id) REFERENCES public.applications (user_id, id)
        ON DELETE SET NULL (application_id)
);

CREATE INDEX IF NOT EXISTS referral_requests_owner_contact
    ON public.referral_requests (user_id, contact_id);
CREATE INDEX IF NOT EXISTS referral_requests_owner_application
    ON public.referral_requests (user_id, application_id) WHERE application_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.touch_referral_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    NEW.updated_at := clock_timestamp();
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.touch_referral_updated_at() FROM PUBLIC, anon, authenticated, service_role;
CREATE OR REPLACE TRIGGER referral_contacts_updated_at BEFORE UPDATE ON public.referral_contacts
    FOR EACH ROW EXECUTE FUNCTION public.touch_referral_updated_at();
CREATE OR REPLACE TRIGGER referral_requests_updated_at BEFORE UPDATE ON public.referral_requests
    FOR EACH ROW EXECUTE FUNCTION public.touch_referral_updated_at();

--= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-read-isolation
--# Only the owner SHALL see stored contacts and requests, including search results and counts.
ALTER TABLE public.referral_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.referral_contacts, public.referral_requests FROM PUBLIC, anon, authenticated, service_role;
-- Keep generated identifiers server-only on write. Supplying a known ID must
-- never reveal another owner's record via a unique constraint error.
GRANT SELECT, DELETE ON public.referral_contacts, public.referral_requests TO authenticated;
GRANT INSERT (user_id, employer, channel, contact_value, notes),
      UPDATE (employer, channel, contact_value, notes) ON public.referral_contacts TO authenticated;
GRANT INSERT (user_id, contact_id, application_id, stage, follow_up_on),
      UPDATE (contact_id, application_id, stage, follow_up_on) ON public.referral_requests TO authenticated;

DROP POLICY IF EXISTS own_contacts ON public.referral_contacts;
CREATE POLICY own_contacts ON public.referral_contacts FOR ALL TO authenticated
    USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS own_requests ON public.referral_requests;
CREATE POLICY own_requests ON public.referral_requests FOR ALL TO authenticated
    USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
