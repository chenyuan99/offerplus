-- Resolve only approved names against the current snapshot, including after a full refresh.
CREATE INDEX IF NOT EXISTS h1b_employers_legal_name ON public.h1b_employers (lower(employer_name));
CREATE INDEX IF NOT EXISTS h1b_employers_alias ON public.h1b_employers (lower(alias)) WHERE alias IS NOT NULL;

--= openspec/changes/add-chrome-extension/specs/chrome-extension/spec.md#requirement-independent-job-checks
--# The extension SHALL present cooldowns, historical filings and sponsorship language as independent evidence and identify unavailable checks.
CREATE OR REPLACE FUNCTION public.match_h1b_employer(company text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH approved(label, legal_name) AS (VALUES
    ('nvidia', 'nvidia corporation'),
    ('palantir', 'palantir technologies inc.'),
    ('palantir technologies', 'palantir technologies inc.')
  ), matches AS (
    SELECT employer_name, filings, first_date, last_date
    FROM public.h1b_employers
    WHERE lower(employer_name) = lower(trim(company))
       OR lower(alias) = lower(trim(company))
       OR lower(employer_name) = (SELECT legal_name FROM approved WHERE label = lower(trim(company)))
    ORDER BY (lower(employer_name) = lower(trim(company))) DESC
    FETCH FIRST 1 ROW WITH TIES
  )
  SELECT CASE
    WHEN count(*) = 1 THEN jsonb_build_object(
      'employer', min(employer_name), 'filings', min(filings),
      'first_date', min(first_date), 'last_date', min(last_date))
    WHEN count(*) > 1 OR EXISTS (
      SELECT FROM public.h1b_employers
      WHERE public.cooldown_review_key(employer_name) = public.cooldown_review_key(company)
    ) THEN jsonb_build_object('state', 'review')
    ELSE jsonb_build_object('state', 'none')
  END FROM matches;
$$;
REVOKE ALL ON FUNCTION public.match_h1b_employer(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.match_h1b_employer(text) TO authenticated, service_role;

-- Keep the extension's existing service-only RPC and lower-case name contract.
CREATE OR REPLACE FUNCTION public.employer_filings(company text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT CASE WHEN result ? 'filings'
    THEN jsonb_set(result, '{employer}', to_jsonb(lower(result->>'employer')))
    ELSE result END
  FROM public.match_h1b_employer(company) AS result;
$$;
