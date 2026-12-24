--= openspec/changes/connect-resume-opportunities/specs/resume-opportunities/spec.md#requirement-opportunity-context
--# Each application and saved job SHALL open an owner-scoped ResumeGPT workspace with an explicitly saved job description.
--= openspec/changes/connect-resume-opportunities/specs/resume-opportunities/spec.md#requirement-confirmed-submission
--# The dashboard SHALL show the confirmed resume text for an application independently of draft links.
BEGIN;
INSERT INTO public.saved_jobs (id,user_id,company_name,job_title,job_url,source,identity_key)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1','11111111-1111-1111-1111-111111111111',
  'Example','Backend','https://example.test/jobs/1','test','sample');
SET LOCAL ROLE authenticated;
DO $$
DECLARE
  bookmark CONSTANT uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1';
  first_version uuid;
  second_version uuid;
BEGIN
  SET LOCAL "request.jwt.claim.sub" = '11111111-1111-1111-1111-111111111111';
  INSERT INTO public.applications (id,user_id,job_title) VALUES (804,auth.uid(),'Backend');
  INSERT INTO public.resume_versions (user_id,name,resume_text) VALUES (auth.uid(),'One','Java') RETURNING id INTO first_version;
  INSERT INTO public.resume_versions (user_id,name,resume_text) VALUES (auth.uid(),'Two','Go') RETURNING id INTO second_version;
  INSERT INTO public.resume_opportunities(user_id,saved_job_id,description,draft_version_id)
    VALUES (auth.uid(),bookmark,'Original',second_version);
  INSERT INTO public.resume_opportunities(user_id,application_id,description)
    VALUES (auth.uid(),804,'Original');
  INSERT INTO public.resume_opportunities(user_id,application_id,description)
    VALUES (auth.uid(),804,'Updated') ON CONFLICT (application_id) DO UPDATE SET description=excluded.description;
  IF (SELECT description FROM public.resume_opportunities WHERE application_id=804) IS DISTINCT FROM 'Updated' THEN
    RAISE EXCEPTION 'Description update failed';
  END IF;
  INSERT INTO public.resume_confirmations(application_id,user_id,resume_version_id) VALUES (804,auth.uid(),first_version);
  INSERT INTO public.application_resume_versions(application_id,user_id,resume_version_id) VALUES (804,auth.uid(),second_version);
  DELETE FROM public.resume_versions WHERE id=second_version;
  IF (SELECT resume_version_id FROM public.resume_confirmations WHERE application_id=804) IS DISTINCT FROM first_version
    OR NOT EXISTS (SELECT 1 FROM public.resume_opportunities WHERE saved_job_id=bookmark AND draft_version_id IS NULL) THEN
    RAISE EXCEPTION 'Draft changes damaged confirmation or bookmark';
  END IF;
  BEGIN
    DELETE FROM public.resume_versions WHERE id=first_version;
    RAISE EXCEPTION 'Deleted confirmed version';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  SET LOCAL "request.jwt.claim.sub" = '22222222-2222-2222-2222-222222222222';
  IF EXISTS (SELECT FROM public.resume_confirmations) OR EXISTS (SELECT FROM public.resume_opportunities) THEN
    RAISE EXCEPTION 'Cross-owner read';
  END IF;
  UPDATE public.resume_opportunities SET description='Foreign' WHERE saved_job_id=bookmark;
  IF FOUND THEN RAISE EXCEPTION 'Cross-owner update'; END IF;
  INSERT INTO public.applications (id,user_id,job_title) VALUES (805,auth.uid(),'Another role');
  BEGIN
    INSERT INTO public.resume_confirmations(application_id,user_id,resume_version_id) VALUES (805,auth.uid(),first_version);
    RAISE EXCEPTION 'Cross-owner confirmation';
  EXCEPTION WHEN insufficient_privilege OR foreign_key_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.resume_opportunities(user_id,application_id,description,draft_version_id)
      VALUES (auth.uid(),805,'Foreign',first_version);
    RAISE EXCEPTION 'Cross-owner version';
  EXCEPTION WHEN insufficient_privilege OR foreign_key_violation THEN NULL;
  END;
END $$;
ROLLBACK;
