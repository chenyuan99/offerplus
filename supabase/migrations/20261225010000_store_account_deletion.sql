-- The existing BEFORE DELETE trigger must run before Auth cascades. A hard
-- deletion records application history, which still needs the parent user.
CREATE OR REPLACE FUNCTION public.handle_user_deleted()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM public.applications WHERE user_id = OLD.id;
  DELETE FROM public.resumes WHERE user_id = OLD.id;
  DELETE FROM public.profiles WHERE id = OLD.id;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION public.handle_user_deleted() FROM PUBLIC, anon, authenticated;

-- Return one batch under the caller's JWT. A refreshed token retains its
-- original session ID, so refreshing alone cannot satisfy the recency check.
CREATE OR REPLACE FUNCTION public.account_deletion_batch()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  files jsonb;
BEGIN
  IF actor IS NULL OR NOT EXISTS (
    SELECT FROM auth.sessions s WHERE s.user_id = actor
      AND s.id = (auth.jwt()->>'session_id')::uuid
      AND s.created_at >= now() - interval '15 minutes'
      AND (s.not_after IS NULL OR s.not_after > now())
  ) THEN
    RAISE insufficient_privilege USING MESSAGE = 'Sign in again';
  END IF;

  SELECT coalesce(jsonb_agg(f), '[]'::jsonb) INTO files FROM (
    SELECT o.bucket_id, o.name FROM storage.objects o
    WHERE o.bucket_id IN ('documents', 'resumes')
      AND split_part(o.name, '/', 1) = actor::text
      AND (o.owner_id IS NULL OR o.owner_id = actor::text)
    ORDER BY o.bucket_id, o.name LIMIT 100
  ) f;
  RETURN jsonb_build_object('owner', actor, 'files', files);
END;
$$;
REVOKE ALL ON FUNCTION public.account_deletion_batch() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.account_deletion_batch() TO authenticated;
