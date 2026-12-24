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
    OR public.employer_filings('expl')->>'filings' IS DISTINCT FROM '1'
    OR public.employer_filings(employer)->>'state' IS DISTINCT FROM 'review' THEN RAISE EXCEPTION 'Unexpected employer summary'; END IF;
END $$;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='22222222-2222-2222-2222-222222222222';
DO $$
BEGIN
  IF EXISTS(SELECT FROM public.saved_jobs) OR has_table_privilege(current_user,'public.saved_jobs','UPDATE')
    OR has_function_privilege(current_user,'public.record_posting(uuid,uuid,timestamptz)','EXECUTE')
    OR has_table_privilege(current_user,'public.extension_grants','SELECT') THEN RAISE EXCEPTION 'permissions'; END IF;
END $$;
SET LOCAL request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
DO $$ BEGIN IF (SELECT count(*) FROM public.saved_jobs) <> 1 THEN RAISE EXCEPTION 'owner read'; END IF; END $$;
ROLLBACK;
