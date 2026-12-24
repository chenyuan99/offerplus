BEGIN;
SET LOCAL ROLE service_role;
SET LOCAL request.headers = '{"x-offerplus-source":"chrome-extension"}';
DO $$
DECLARE
  employer CONSTANT text := 'Example';
  legal_name CONSTANT text := 'Example Inc';
  application_field CONSTANT text := 'application_id';
  job_name CONSTANT text := 'Dev';
  alice uuid := '11111111-1111-1111-1111-111111111111';
  bob uuid := '22222222-2222-2222-2222-222222222222';
  url text := 'https://jobs.lever.co/one/123';
  job public.saved_jobs;
  app bigint;
BEGIN
  INSERT INTO public.h1b_employers
    (employer_name,alias,filings,certified,certified_withdrawn,denied,withdrawn,first_date,last_date,last_decision)
  VALUES (legal_name,'EXPL',1,1,0,0,0,'2025-01-01','2025-01-01','2025-01-07');
--= openspec/changes/add-chrome-extension/specs/chrome-extension/spec.md#requirement-private-bookmarks
--# The system SHALL save one private bookmark per owner and job identity without creating an application.
  job := public.save_posting(alice,url,employer,job_name,'Lever');
  IF (public.save_posting(alice,url||'?utm_source=test',employer,job_name,'Lever')).id <> job.id
      OR EXISTS(SELECT FROM public.applications WHERE user_id=alice) THEN RAISE EXCEPTION 'save changed history'; END IF;
  IF public.record_posting(bob,job.id,now()) IS NOT NULL THEN RAISE EXCEPTION 'foreign conversion'; END IF;
--= openspec/changes/add-chrome-extension/specs/chrome-extension/spec.md#requirement-confirmed-application-tracking
--# The system SHALL record a confirmed external submission exactly once and never submit a form on an employer site.
  app := public.record_posting(alice,job.id,now());
  IF public.record_posting(alice,job.id,now()) IS DISTINCT FROM app OR
    (SELECT count(*) FROM public.application_events WHERE source='chrome-extension' AND action='create') <> 1
    THEN RAISE EXCEPTION 'conversion retry'; END IF;
--= openspec/changes/add-chrome-extension/specs/chrome-extension/spec.md#requirement-prior-applications
--# The system SHALL distinguish exact live application matches from possible matches and failed lookups.
  IF public.posting_history(alice,url||'/apply',employer,job_name)->>application_field IS DISTINCT FROM app::text
    OR public.posting_history(alice,'https://jobs.lever.co/two/123',employer,job_name)->>'possible_id' IS DISTINCT FROM app::text
    THEN RAISE EXCEPTION 'tenant isolation'; END IF;
  UPDATE public.applications SET deleted_at=now() WHERE id=app;
  IF public.posting_history(alice,url,employer,job_name)->>application_field IS NOT NULL THEN RAISE EXCEPTION 'deleted match'; END IF;
  INSERT INTO public.applications(user_id,job_link) VALUES(alice,'https://www.linkedin.com/jobs/search/?currentJobId=123&trk=abc') RETURNING id INTO app;
  IF public.posting_history(alice,'https://www.linkedin.com/jobs/view/123','X','Y')->>application_field IS DISTINCT FROM app::text
    THEN RAISE EXCEPTION 'legacy match'; END IF;
  IF public.employer_filings(legal_name)->>'filings' IS DISTINCT FROM '1'
    OR public.employer_filings('expl') IS DISTINCT FROM public.employer_filings(legal_name)
    OR public.employer_filings(employer)->>'state' IS DISTINCT FROM 'review' THEN RAISE EXCEPTION 'Unexpected employer summary'; END IF;
END $$;
--= openspec/changes/add-chrome-extension/specs/chrome-extension/spec.md#requirement-independent-job-checks
--# The extension SHALL present cooldowns, historical filings and sponsorship language as independent evidence and identify unavailable checks.
-- The two similarly named Palantir employers must never share a filing total.
DO $$
DECLARE
  nvidia_legal CONSTANT text := 'NVIDIA Corporation';
  palantir_brand CONSTANT text := 'Palantir';
  dot_net CONSTANT text := 'Palantir.net Inc.';
  filing_count CONSTANT text := 'filings';
  needs_review CONSTANT jsonb := '{"state":"review"}';
BEGIN
  INSERT INTO public.h1b_employers
    (employer_name, filings, certified, certified_withdrawn, denied, withdrawn, first_date, last_date, last_decision)
  VALUES
    (nvidia_legal, 11, 11, 0, 0, 0, '2024-12-31', '2025-01-02', '2025-01-07'),
    ('PALANTIR TECHNOLOGIES INC.', 7, 7, 0, 0, 0, '2025-01-03', '2025-01-04', '2025-01-09'),
    (dot_net, 2, 2, 0, 0, 0, '2025-01-05', '2025-01-06', '2025-01-10');
  IF public.employer_filings(' nViDiA ')->>filing_count IS DISTINCT FROM '11'
    OR public.employer_filings('Palantir Technologies')->>filing_count IS DISTINCT FROM '7'
    OR public.employer_filings(palantir_brand) IS DISTINCT FROM public.employer_filings('PALANTIR TECHNOLOGIES INC.')
    OR public.employer_filings(dot_net)->>filing_count IS DISTINCT FROM '2'
    OR public.employer_filings('Palantir.net') IS DISTINCT FROM needs_review
    OR public.employer_filings('NVIDIA Labs') IS DISTINCT FROM '{"state":"none"}'::jsonb
    THEN RAISE EXCEPTION 'Incorrect H-1B employer match'; END IF;
  UPDATE public.h1b_employers SET alias = palantir_brand WHERE employer_name = dot_net;
  IF public.employer_filings(palantir_brand) IS DISTINCT FROM needs_review
    THEN RAISE EXCEPTION 'Ambiguous alias returned a count'; END IF;
  UPDATE public.h1b_employers SET alias = nvidia_legal WHERE employer_name = dot_net;
  IF public.employer_filings(nvidia_legal)->>filing_count IS DISTINCT FROM '11'
    THEN RAISE EXCEPTION 'Alias displaced an exact name'; END IF;
END $$;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='22222222-2222-2222-2222-222222222222';
DO $$
DECLARE
  execute_permission CONSTANT text := 'EXECUTE';
BEGIN
  IF public.match_h1b_employer('NVIDIA')->>'employer' IS DISTINCT FROM 'NVIDIA Corporation'
    OR has_function_privilege('anon','public.match_h1b_employer(text)',execute_permission)
    OR has_function_privilege(current_user,'public.employer_filings(text)',execute_permission)
    THEN RAISE EXCEPTION 'Incorrect H-1B lookup access'; END IF;
  IF EXISTS(SELECT FROM public.saved_jobs) OR has_table_privilege(current_user,'public.saved_jobs','UPDATE')
    OR has_function_privilege(current_user,'public.record_posting(uuid,uuid,timestamptz)',execute_permission)
    OR has_table_privilege(current_user,'public.extension_grants','SELECT') THEN RAISE EXCEPTION 'permissions'; END IF;
END $$;
SET LOCAL request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
DO $$ BEGIN IF (SELECT count(*) FROM public.saved_jobs) <> 1 THEN RAISE EXCEPTION 'owner read'; END IF; END $$;
ROLLBACK;
