BEGIN;
--= openspec/changes/add-job-side-panel/specs/job-side-panel/spec.md#requirement-reviewed-destination
--# The panel SHALL transfer only explicitly reviewed description text to an unambiguous, unchanged opportunity owned by the current grant.
SET LOCAL ROLE service_role;
SET LOCAL request.headers = '{"x-offerplus-source":"chrome-extension"}';
DO $$
DECLARE
  alice CONSTANT uuid := '11111111-1111-1111-1111-111111111111';
  bob CONSTANT uuid := '22222222-2222-2222-2222-222222222222';
  link CONSTANT text := 'https://jobs.lever.co/one/385';
  employer CONSTANT text := 'Example';
  role_name CONSTANT text := 'Designer';
  site CONSTANT text := 'Lever';
  prior jsonb;
  job uuid;
  app bigint;
BEGIN
  prior := public.posting_history(alice,link,employer,role_name);
  job := (public.tailor_reviewed_posting(alice,link,employer,role_name,site,'Approved',prior)->>'savedJobId')::uuid;
  prior := public.posting_history(alice,link,employer,role_name);
  PERFORM public.tailor_reviewed_posting(alice,link,employer,role_name,site,'',prior);
  IF NOT EXISTS (SELECT FROM public.resume_opportunities WHERE saved_job_id=job AND description='Approved')
    OR EXISTS (SELECT FROM public.applications WHERE user_id=alice AND job_link=link)
    THEN RAISE EXCEPTION 'Blank review replaced text or created an application'; END IF;
  BEGIN
    PERFORM public.tailor_reviewed_posting(bob,link,employer,role_name,site,'Foreign',prior);
    RAISE EXCEPTION 'Accepted a foreign target';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  app := public.record_posting(alice,job,now());
  BEGIN
    PERFORM public.tailor_reviewed_posting(alice,link,employer,role_name,site,'Stale',prior);
    RAISE EXCEPTION 'Accepted a converted bookmark';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  prior := public.posting_history(alice,link,employer,role_name);
  IF public.tailor_reviewed_posting(alice,link,employer,role_name,site,'Current',prior)
    IS DISTINCT FROM jsonb_build_object('applicationId',app) THEN RAISE EXCEPTION 'Wrong application'; END IF;
  INSERT INTO public.applications(user_id,job_link) VALUES(alice,link);
  BEGIN
    PERFORM public.tailor_reviewed_posting(alice,link,employer,role_name,site,'Ambiguous',prior);
    RAISE EXCEPTION 'Accepted duplicate exact matches';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  IF NOT EXISTS (SELECT FROM public.resume_opportunities WHERE application_id=app AND description='Current')
    THEN RAISE EXCEPTION 'Overwrote an ambiguous match'; END IF;
END $$;
ROLLBACK;
