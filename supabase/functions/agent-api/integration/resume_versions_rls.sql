-- Run only in a disposable test database after auth shim, base_schema.sql,
-- resume versions and RenderCV migrations. Fixtures are rolled back.
--= openspec/changes/integrate-resumegpt/specs/resume-analysis/spec.md#requirement-user-owned-resume-versions
--# The system SHALL let authenticated users create and select named resume text versions and associate a version and similarity result with their own application without exposing another user's data.
BEGIN;
SET LOCAL ROLE authenticated;
DO $$
DECLARE
  alice_version CONSTANT UUID := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  bob_version CONSTANT UUID := 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
BEGIN
  SET LOCAL "request.jwt.claim.sub" = '11111111-1111-1111-1111-111111111111';
  INSERT INTO public.applications (id,user_id,job_title) VALUES
    (701,auth.uid(),'Alice role'),
    (703,auth.uid(),'Alice unlinked role');
  --= openspec/changes/support-rendercv-yaml/specs/rendercv-workspace/spec.md#requirement-version-fidelity
  --# ResumeGPT SHALL save owner-scoped YAML snapshots with readable matching text and restore and download the selected source without altering plain versions or submitted files.
  INSERT INTO public.resume_versions (id,user_id,name,resume_text,rendercv_yaml) VALUES
    (alice_version,auth.uid(),'Alice resume','Alice',E'cv:\r\n  name: Alice\r\n');
  IF NOT EXISTS (SELECT FROM public.resume_versions WHERE id=alice_version AND
      rendercv_yaml=E'cv:\r\n  name: Alice\r\n') THEN
    RAISE EXCEPTION 'Source changed';
  END IF;
  BEGIN
    UPDATE public.resume_versions SET rendercv_yaml=NULL WHERE id=alice_version;
    RAISE EXCEPTION 'Unexpected YAML mutation';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.resume_versions(user_id,name,resume_text,rendercv_yaml)
      VALUES(auth.uid(),'Oversized','Example',repeat('é',32769));
    RAISE EXCEPTION 'Oversized YAML accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  INSERT INTO public.application_resume_versions
    (application_id,user_id,resume_version_id,similarity_score,keyword_coverage)
  VALUES (701,auth.uid(),alice_version,80,50);
  SET LOCAL "request.jwt.claim.sub" = '22222222-2222-2222-2222-222222222222';
  INSERT INTO public.applications (id,user_id,job_title) VALUES
    (702,auth.uid(),'Bob role');
  INSERT INTO public.resume_versions (id,user_id,name,resume_text) VALUES
    (bob_version,auth.uid(),'Bob resume','Bob private text');
  IF EXISTS (SELECT 1 FROM public.resume_versions WHERE id=alice_version) THEN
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
    UPDATE public.resume_versions SET name='Updated' WHERE id=bob_version;
    RAISE EXCEPTION 'Unexpected mutation of immutable snapshot';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.application_resume_versions (application_id,user_id,resume_version_id)
    VALUES (702,auth.uid(),alice_version);
    RAISE EXCEPTION 'Unexpected cross-account resume association';
  EXCEPTION WHEN insufficient_privilege OR foreign_key_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.application_resume_versions (application_id,user_id,resume_version_id)
    VALUES (703,auth.uid(),bob_version);
    RAISE EXCEPTION 'Unexpected cross-account application association';
  EXCEPTION WHEN insufficient_privilege OR foreign_key_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.application_resume_versions
      (application_id,user_id,resume_version_id,similarity_score,keyword_coverage)
    VALUES (702,auth.uid(),bob_version,110,50);
    RAISE EXCEPTION 'Unexpected out-of-range score';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  INSERT INTO public.application_resume_versions (application_id,user_id,resume_version_id)
  VALUES (702,auth.uid(),bob_version);
  DELETE FROM public.resume_versions WHERE id=bob_version;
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
