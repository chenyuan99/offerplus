BEGIN;
DO $$
DECLARE
  actor CONSTANT uuid := '11111111-1111-1111-1111-111111111111';
  other_user CONSTANT uuid := '22222222-2222-2222-2222-222222222222';
  recent_session CONSTANT uuid := gen_random_uuid();
  stale_session CONSTANT uuid := gen_random_uuid();
  batch jsonb;
BEGIN
  INSERT INTO auth.sessions(id,user_id,created_at) VALUES
    (recent_session, actor, now()), (stale_session, actor, now() - interval '16 minutes');
  INSERT INTO storage.objects(bucket_id,name,owner_id) VALUES
    ('resumes',actor || '/resume.pdf',NULL),
    ('documents',other_user || '/other.pdf',NULL),
    ('documents',actor || '/other.pdf',other_user::text);
  INSERT INTO public.applications(user_id,job_title,status) SELECT id,'Test role','applied' FROM auth.users;
  INSERT INTO public.resumes(user_id) SELECT id FROM auth.users;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub',actor,'session_id',stale_session)::text, true);
  BEGIN
    PERFORM public.account_deletion_batch();
    RAISE EXCEPTION 'Allowed stale session';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub',actor,'session_id',recent_session)::text, true);
  batch := public.account_deletion_batch();
  IF batch->>'owner' IS DISTINCT FROM actor::text
    OR NOT (batch->'files' @> jsonb_build_array(jsonb_build_object('bucket_id','resumes','name',actor || '/resume.pdf')))
    OR batch::text LIKE '%other.pdf%' THEN RAISE EXCEPTION 'Wrong file scope'; END IF;
  RESET ROLE;

  -- Simulate Auth hard deletion with history and product metrics triggers installed.
  DELETE FROM auth.users WHERE id = actor;
  IF EXISTS (SELECT FROM public.applications WHERE user_id = actor)
    OR EXISTS (SELECT FROM public.application_events WHERE user_id = actor)
    OR EXISTS (SELECT FROM public.profiles WHERE id = actor)
    OR EXISTS (SELECT FROM public.resumes WHERE user_id = actor)
    OR EXISTS (SELECT FROM product_metrics.daily WHERE account = actor)
    OR NOT EXISTS (SELECT FROM public.applications WHERE user_id = other_user)
    THEN RAISE EXCEPTION 'Wrong deletion scope'; END IF;
END;
$$;
ROLLBACK;
