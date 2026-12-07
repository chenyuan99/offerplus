-- User-owned application restrictions, independent of application history.
--= openspec/changes/add-employer-cooldowns/specs/employer-cooldowns/spec.md#requirement-private-employer-records
--# The system SHALL store the employer, start date, optional earliest eligible date, reason or source, and notes in an owner-scoped record independent of applications.
CREATE TABLE IF NOT EXISTS public.employer_cooldowns (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  company_name text NOT NULL CHECK (char_length(btrim(company_name)) BETWEEN 1 AND 300),
  company_key text GENERATED ALWAYS AS (lower(btrim(company_name))) STORED,
  starts_on date NOT NULL,
  eligible_on date,
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 2000),
  notes text CHECK (char_length(notes) <= 10000),
  cleared_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT employer_cooldowns_dates CHECK (eligible_on IS NULL OR eligible_on >= starts_on),
  UNIQUE (user_id, company_key)
);
ALTER TABLE public.employer_cooldowns ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Owners manage cooldowns" ON public.employer_cooldowns;
CREATE POLICY "Owners manage cooldowns" ON public.employer_cooldowns
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.employer_cooldowns TO authenticated;
REVOKE ALL ON public.employer_cooldowns FROM anon;

-- Legal suffixes and punctuation can suggest a match, but cannot establish identity.
CREATE OR REPLACE FUNCTION public.cooldown_review_key(company text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT regexp_replace(
    regexp_replace(lower(trim(company)), '([[:space:],.]+(incorporated|inc|corporation|corp|llc|limited|ltd|plc))[.[:space:]]*$', ''),
    '[^[:alnum:]]+', '', 'g')
$$;

--= openspec/changes/add-employer-cooldowns/specs/employer-cooldowns/spec.md#requirement-employer-review
--# The eligibility check SHALL block automation for a possible employer match until the user verifies the employer.
CREATE OR REPLACE FUNCTION public.cooldown_needs_review(owner_id uuid, company text)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.employer_cooldowns c
    WHERE c.user_id = owner_id AND c.cleared_at IS NULL
      AND c.company_key <> lower(trim(company))
      AND (c.eligible_on IS NULL OR c.eligible_on > (now() AT TIME ZONE 'UTC')::date)
      AND public.cooldown_review_key(c.company_name) = public.cooldown_review_key(company)
  )
$$;
REVOKE ALL ON FUNCTION public.cooldown_needs_review(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cooldown_needs_review(uuid, text) TO authenticated, service_role;
