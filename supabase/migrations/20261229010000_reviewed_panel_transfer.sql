--= openspec/changes/add-job-side-panel/specs/job-side-panel/spec.md#requirement-reviewed-destination
--# The panel SHALL transfer only explicitly reviewed description text to an unambiguous, unchanged opportunity owned by the current grant.
CREATE OR REPLACE FUNCTION public.tailor_reviewed_posting(
  owner_id uuid, link text, company text, title text, platform text, reviewed text, expected jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  posting text := public.posting_key(link);
  bookmark uuid;
  application bigint;
  result jsonb;
  conflict CONSTANT text := 'Check this posting again';
BEGIN
  -- Serialize with bookmark conversion. Never treat the first of multiple exact matches as unique.
  SELECT s.id INTO bookmark FROM public.saved_jobs s
    WHERE s.user_id=owner_id AND s.identity_key=posting FOR UPDATE;
  IF expected IS DISTINCT FROM public.posting_history(owner_id,link,company,title) THEN
    RAISE unique_violation USING MESSAGE=conflict;
  END IF;
  application := (expected->>'application_id')::bigint;
  IF application IS NOT NULL THEN
    PERFORM FROM public.applications a WHERE a.user_id=owner_id AND a.id=application
      AND a.deleted_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN RAISE unique_violation USING MESSAGE=conflict; END IF;
  ELSIF bookmark IS NULL THEN
    -- The owner/identity uniqueness constraint rejects a racing save before any replacement.
    INSERT INTO public.saved_jobs(user_id,job_url,company_name,job_title,source,identity_key)
      VALUES(owner_id,link,company,title,platform,posting) RETURNING id INTO bookmark;
  END IF;
  result := public.tailor_posting(owner_id,link,company,title,platform,reviewed);
  IF result IS DISTINCT FROM (CASE WHEN application IS NULL THEN jsonb_build_object('savedJobId',bookmark)
                                 ELSE jsonb_build_object('applicationId',application) END)
    OR (SELECT count(*) FROM public.applications a WHERE a.user_id=owner_id AND a.deleted_at IS NULL
      AND (a.id=(SELECT s.application_id FROM public.saved_jobs s WHERE s.id=bookmark AND s.user_id=owner_id)
        OR public.posting_key(a.job_link)=posting)) <> (CASE WHEN application IS NULL THEN 0 ELSE 1 END)
  THEN
    -- Roll back even if the destination changed inside the transfer.
    RAISE unique_violation USING MESSAGE=conflict;
  END IF;
  RETURN result;
END $$;

REVOKE ALL ON FUNCTION public.tailor_reviewed_posting(uuid,text,text,text,text,text,jsonb)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tailor_reviewed_posting(uuid,text,text,text,text,text,jsonb) TO service_role;
