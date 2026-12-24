CREATE TABLE IF NOT EXISTS public.h1b_employers (
  employer_name text PRIMARY KEY,
  alias text,
  filings integer NOT NULL CHECK (filings > 0),
  certified integer NOT NULL CHECK (certified >= 0),
  certified_withdrawn integer NOT NULL CHECK (certified_withdrawn >= 0),
  denied integer NOT NULL CHECK (denied >= 0),
  withdrawn integer NOT NULL CHECK (withdrawn >= 0),
  first_date date NOT NULL,
  last_date date NOT NULL,
  last_decision date NOT NULL,
  common_roles text,
  median_annual_wage numeric,
  search_name text GENERATED ALWAYS AS (employer_name || ' ' || coalesce(alias, '')) STORED,
  CHECK (certified + certified_withdrawn + denied + withdrawn = filings),
  CHECK (first_date <= last_date)
);

ALTER TABLE public.h1b_employers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.h1b_employers FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.h1b_employers TO anon, authenticated;
GRANT ALL ON public.h1b_employers TO service_role;
DROP POLICY IF EXISTS read_employer_summaries ON public.h1b_employers;
CREATE POLICY read_employer_summaries ON public.h1b_employers FOR SELECT TO anon, authenticated USING (true);
CREATE INDEX IF NOT EXISTS h1b_employers_rank ON public.h1b_employers (filings DESC, employer_name);
CREATE INDEX IF NOT EXISTS h1b_employers_review ON public.h1b_employers (public.cooldown_review_key(employer_name));

-- Return the same contract to the extension. Require an exact name or
-- curated alias for a count. A possible legal suffix match needs review.
CREATE OR REPLACE FUNCTION public.employer_filings(company text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT coalesce((
    SELECT jsonb_build_object('employer', lower(employer_name), 'filings', filings,
      'first_date', first_date, 'last_date', last_date)
    FROM public.h1b_employers
    WHERE lower(employer_name) = lower(trim(company)) OR lower(alias) = lower(trim(company))
    ORDER BY (lower(employer_name) = lower(trim(company))) DESC LIMIT 1
  ), jsonb_build_object('state', CASE WHEN EXISTS (
    SELECT FROM public.h1b_employers
    WHERE public.cooldown_review_key(employer_name) = public.cooldown_review_key(company)
  ) THEN 'review' ELSE 'none' END));
$$;
REVOKE ALL ON FUNCTION public.employer_filings(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.employer_filings(text) TO service_role;
