BEGIN;
INSERT INTO auth.sessions(id,user_id,created_at) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','11111111-1111-1111-1111-111111111111',now()),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','11111111-1111-1111-1111-111111111111',now() - interval '16 minutes');
INSERT INTO storage.objects(bucket_id,name,owner_id) VALUES
  ('resumes','11111111-1111-1111-1111-111111111111/resume.pdf',NULL),
  ('documents','22222222-2222-2222-2222-222222222222/other.pdf',NULL),
  ('documents','11111111-1111-1111-1111-111111111111/other.pdf','22222222-2222-2222-2222-222222222222');
INSERT INTO public.applications(user_id,job_title,status) SELECT id,'Test role','applied' FROM auth.users;
INSERT INTO public.resumes(user_id) SELECT id FROM auth.users;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","session_id":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"}';
DO $$
BEGIN
  PERFORM public.account_deletion_batch();
  RAISE EXCEPTION 'Allowed stale session';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END;
$$;
SET LOCAL request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","session_id":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"}';
DO $$
DECLARE batch jsonb := public.account_deletion_batch();
BEGIN
  IF batch->>'owner' IS DISTINCT FROM auth.uid()::text
    OR NOT (batch->'files' @> '[{"bucket_id":"resumes","name":"11111111-1111-1111-1111-111111111111/resume.pdf"}]')
    OR batch::text LIKE '%other.pdf%' THEN RAISE EXCEPTION 'Wrong file scope'; END IF;
END;
$$;
RESET ROLE;
-- Simulate Auth hard deletion with history and product metrics triggers installed.
DELETE FROM auth.users WHERE id = '11111111-1111-1111-1111-111111111111';
DO $$
DECLARE actor uuid := '11111111-1111-1111-1111-111111111111';
BEGIN
  IF EXISTS (SELECT FROM public.applications WHERE user_id = actor)
    OR EXISTS (SELECT FROM public.application_events WHERE user_id = actor)
    OR EXISTS (SELECT FROM public.profiles WHERE id = actor)
    OR EXISTS (SELECT FROM public.resumes WHERE user_id = actor)
    OR EXISTS (SELECT FROM product_metrics.daily WHERE account = actor)
    OR NOT EXISTS (SELECT FROM public.applications WHERE user_id = '22222222-2222-2222-2222-222222222222')
    THEN RAISE EXCEPTION 'Wrong deletion scope'; END IF;
END;
$$;
ROLLBACK;
