-- Run with psql -X -v ON_ERROR_STOP=1 in an empty, disposable PostgreSQL database.
BEGIN;
CREATE ROLE authenticated;
CREATE ROLE anon;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS
  $$ SELECT '00000000-0000-0000-0000-000000000001'::uuid $$;
CREATE TABLE public.applications (company_name text, user_id uuid, deleted_at timestamptz);
CREATE TABLE public.jobgpt_jobposting (company_name text, active boolean, is_visible boolean);
GRANT USAGE ON SCHEMA auth TO authenticated;
GRANT SELECT ON public.applications, public.jobgpt_jobposting TO authenticated;

\ir ../migrations/20261226150000_application_company_suggestions.sql
\ir ../migrations/20261226150000_application_company_suggestions.sql

INSERT INTO public.applications VALUES
  (' Acme ', auth.uid(), NULL), ('My Co', auth.uid(), NULL),
  ('Private', '00000000-0000-0000-0000-000000000002', NULL),
  ('Deleted', auth.uid(), now());
INSERT INTO public.jobgpt_jobposting VALUES
  ('ACME', true, true), ('Hidden', true, false), ('Closed', false, true),
  ('   ', true, true), (NULL, true, true), ('100% Works', true, true);
INSERT INTO public.jobgpt_jobposting
  SELECT 'Company ' || n, true, true FROM generate_series(10, 31) n;

SET LOCAL ROLE authenticated;
--= openspec/changes/lazy-load-application-companies/specs/application-company-suggestions/spec.md#requirement-company-sources
--# Suggestions SHALL return distinct matching names from the user's live applications and active public job postings in bounded pages.
DO $$
BEGIN
  ASSERT NOT has_function_privilege('anon', 'public.application_company_suggestions(text,text)', 'EXECUTE');
  ASSERT ARRAY(SELECT name FROM public.application_company_suggestions('')) =
    ARRAY['100% Works', 'Acme'] || ARRAY(SELECT 'Company ' || n FROM generate_series(10, 28) n);
  ASSERT ARRAY(SELECT name FROM public.application_company_suggestions('', 'COMPANY 27')) =
    ARRAY['Company 28', 'Company 29', 'Company 30', 'Company 31', 'My Co'];
  ASSERT ARRAY(SELECT name FROM public.application_company_suggestions(' cM ')) = ARRAY['Acme'];
  ASSERT ARRAY(SELECT name FROM public.application_company_suggestions('%')) = ARRAY['100% Works'];
END $$;
ROLLBACK;
