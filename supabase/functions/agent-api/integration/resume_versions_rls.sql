-- Run only in a disposable test database after auth shim, base_schema.sql,
-- and 20261207190000_resume_versions.sql. Fixtures are rolled back.
--= openspec/changes/integrate-resumegpt/specs/resume-analysis/spec.md#requirement-user-owned-resume-versions
--# The system SHALL let authenticated users create and select named resume text versions and associate a version and similarity result with their own application without exposing another user's data.
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '11111111-1111-1111-1111-111111111111';
INSERT INTO public.applications (id,user_id,job_title) VALUES
  (701,auth.uid(),'Alice role'),
  (703,auth.uid(),'Alice unlinked role');
INSERT INTO public.resume_versions (id,user_id,name,resume_text) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',auth.uid(),'Alice resume','Alice private text');
INSERT INTO public.application_resume_versions
  (application_id,user_id,resume_version_id,similarity_score,keyword_coverage)
VALUES (701,auth.uid(),'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',80,50);
SET LOCAL "request.jwt.claim.sub" = '22222222-2222-2222-2222-222222222222';
INSERT INTO public.applications (id,user_id,job_title) VALUES
  (702,auth.uid(),'Bob role');
INSERT INTO public.resume_versions (id,user_id,name,resume_text) VALUES
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',auth.uid(),'Bob resume','Bob private text');
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.resume_versions WHERE id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') THEN
    RAISE EXCEPTION 'Unexpected cross-account version visibility';
  END IF;
  IF EXISTS (SELECT 1 FROM public.application_resume_versions WHERE application_id=701) THEN
    RAISE EXCEPTION 'Unexpected cross-account link visibility';
  END IF;
  UPDATE public.application_resume_versions SET similarity_score=30 WHERE application_id=701;
  IF FOUND THEN
    RAISE EXCEPTION 'Unexpected cross-account link update';
  END IF;
  BEGIN
    UPDATE public.resume_versions SET name='Updated' WHERE id='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
    RAISE EXCEPTION 'Unexpected mutation of immutable snapshot';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.application_resume_versions (application_id,user_id,resume_version_id)
    VALUES (702,auth.uid(),'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
    RAISE EXCEPTION 'Unexpected cross-account resume association';
  EXCEPTION WHEN insufficient_privilege OR foreign_key_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.application_resume_versions (application_id,user_id,resume_version_id)
    VALUES (703,auth.uid(),'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
    RAISE EXCEPTION 'Unexpected cross-account application association';
  EXCEPTION WHEN insufficient_privilege OR foreign_key_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.application_resume_versions
      (application_id,user_id,resume_version_id,similarity_score,keyword_coverage)
    VALUES (702,auth.uid(),'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',110,50);
    RAISE EXCEPTION 'Unexpected out-of-range score';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END
$$;
INSERT INTO public.application_resume_versions (application_id,user_id,resume_version_id)
VALUES (702,auth.uid(),'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
DELETE FROM public.resume_versions WHERE id='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.application_resume_versions WHERE application_id=702) THEN
    RAISE EXCEPTION 'Deleted version retained its application link';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.applications WHERE id=702 AND job_title='Bob role') THEN
    RAISE EXCEPTION 'Application was changed or removed';
  END IF;
END
$$;
SET LOCAL ROLE anon;
DO $$
BEGIN
  BEGIN
    PERFORM 1 FROM public.resume_versions;
    RAISE EXCEPTION 'Anonymous read unexpectedly permitted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END
$$;
ROLLBACK;
