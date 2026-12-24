BEGIN;
INSERT INTO auth.users(id) VALUES (gen_random_uuid()), (gen_random_uuid());
DO $$ BEGIN
  IF (SELECT count(DISTINCT username) FROM public.profiles) <> 3
    OR NOT EXISTS (SELECT FROM public.profiles WHERE username='existing') THEN
    RAISE EXCEPTION 'Signups must coexist with previously unnamed profiles';
  END IF;
END $$;

INSERT INTO public.h1b_applications(case_number, case_status) VALUES ('test-case','CERTIFIED')
  ON CONFLICT (case_number) DO UPDATE SET case_status = excluded.case_status;
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM public.h1b_applications WHERE job_id='legacy-job' AND case_number IS NULL)
    OR get_h1b_filtered_applications('{"status":"CERTIFIED"}')->'pagination'->>'totalRecords' IS DISTINCT FROM '1' THEN
    RAISE EXCEPTION 'H-1B repair lost legacy data or broke filtering';
  END IF;
  IF NOT EXISTS (SELECT FROM public.tracks_job j JOIN public.tracks_company c ON j.company_id=c.id) THEN
    RAISE EXCEPTION 'Reference data lost during replay';
  END IF;
  IF NOT EXISTS (SELECT FROM storage.buckets WHERE id='documents' AND NOT public) THEN
    RAISE EXCEPTION 'Document bucket must be private';
  END IF;
END $$;

INSERT INTO storage.objects (bucket_id,name) VALUES
  ('documents','11111111-1111-1111-1111-111111111111/resume.pdf'),
  ('documents','22222222-2222-2222-2222-222222222222/resume.pdf');
SET LOCAL ROLE anon;
DO $$ BEGIN
  IF EXISTS (SELECT FROM storage.objects) THEN RAISE EXCEPTION 'Public document access'; END IF;
END $$;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '11111111-1111-1111-1111-111111111111';
DO $$ BEGIN
  IF (SELECT array_agg(name) FROM storage.objects) IS DISTINCT FROM ARRAY[auth.uid()::text || '/resume.pdf'] THEN
    RAISE EXCEPTION 'Document read must be owner-only';
  END IF;
END $$;
ROLLBACK;
