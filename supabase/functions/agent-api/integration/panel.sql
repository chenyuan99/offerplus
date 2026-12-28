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
  employer CONSTANT text := 'Transfer Studio';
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
  INSERT INTO public.extension_grants(id,user_id,redirect_uri,challenge,token_hash,scopes,expires_at)
VALUES('aaaaaaa1-aaaa-aaaa-aaaa-aaaaaaaaaaaa',alice,'callback','test','example',ARRAY['resume_panel:read'],now()+interval '1 minute');
END $$;
SET LOCAL ROLE authenticated;
--= openspec/changes/add-job-side-panel/specs/job-side-panel/spec.md#requirement-confirmed-original
--# The workspace SHALL confirm only an explicitly chosen owned employer event with verified original bytes independently of version selection, linking and application tracking.
DO $$
DECLARE
  alice CONSTANT uuid := '11111111-1111-1111-1111-111111111111';
  bob CONSTANT uuid := '22222222-2222-2222-2222-222222222222';
  callback_url CONSTANT text := 'callback';
  token CONSTANT uuid := 'aaaaaaa1-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  app bigint;
  v uuid;
  a uuid;
  b uuid;
  checksum_a text;
  checksum_b text;
BEGIN
  PERFORM set_config('request.jwt.claim.sub',alice::text,true);
  INSERT INTO public.applications(user_id,job_link) VALUES(alice,'https://example.test/private') RETURNING id INTO app;
  IF NOT public.verify_chrome_panel(alice,token,callback_url,app,NULL)
    OR public.verify_chrome_panel(alice,token,'other',app,NULL)
    OR public.verify_chrome_panel(alice,token,callback_url,app,gen_random_uuid())
    THEN RAISE EXCEPTION 'Wrong pairing'; END IF;
  INSERT INTO public.resume_versions(user_id,name,resume_text) VALUES(alice,'Test','Java') RETURNING id INTO v;
  INSERT INTO public.resume_events(user_id,application_id,kind,method,occurred_on,employer,role,description,version_id,version_name,resume_text,file_name,document)
    VALUES(alice,app,'employer','Portal',current_date-1,'Example','Engineer','Original',v,'Test','Java','same.pdf','%PDF-1.4 one endobj %%EOF'::bytea)
    RETURNING id,checksum INTO a,checksum_a;
  INSERT INTO public.resume_events(user_id,application_id,kind,method,occurred_on,employer,role,description,version_id,version_name,resume_text,file_name,document)
    VALUES(alice,app,'employer','Portal',current_date,'Example','Engineer','Original',v,'Test','Java','same.pdf','%PDF-1.4 two endobj %%EOF'::bytea)
    RETURNING id,checksum INTO b,checksum_b;
  INSERT INTO public.resume_confirmations(application_id,user_id,resume_version_id) VALUES(app,alice,v);
  IF EXISTS (SELECT FROM public.resume_confirmations WHERE application_id=app AND confirmed_file_event IS NOT NULL)
    THEN RAISE EXCEPTION 'Inferred original'; END IF;
  BEGIN
    PERFORM public.confirm_original_event(alice,app,a,v,checksum_b,b);
    RAISE EXCEPTION 'Accepted wrong bytes';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'Original unavailable' THEN RAISE; END IF; END;
  PERFORM public.confirm_original_event(alice,app,a,v,checksum_a,b);
  PERFORM public.confirm_original_event(alice,app,a,v,checksum_a,b);
  BEGIN
    PERFORM public.confirm_original_event(alice,app,b,v,checksum_b,b);
    RAISE EXCEPTION 'Replaced newer confirmation';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  IF NOT EXISTS (SELECT FROM public.resume_confirmations WHERE application_id=app AND event_id=a AND confirmed_file_event=a)
    OR EXISTS (SELECT FROM public.application_resume_versions WHERE application_id=app)
    THEN RAISE EXCEPTION 'Wrong file or link'; END IF;
  INSERT INTO public.applications(user_id,job_link) VALUES(alice,'https://example.test/private');
  IF public.verify_chrome_panel(alice,token,callback_url,app,NULL)
    THEN RAISE EXCEPTION 'Accepted duplicate job on return'; END IF;
  PERFORM set_config('request.jwt.claim.sub',bob::text,true);
  IF public.verify_chrome_panel(alice,token,callback_url,app,NULL) OR public.verify_chrome_panel(bob,token,callback_url,app,NULL)
    THEN RAISE EXCEPTION 'Foreign grant'; END IF;
  BEGIN
    PERFORM public.confirm_original_event(alice,app,b,v,checksum_b,a);
    RAISE EXCEPTION 'Foreign confirmation';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
