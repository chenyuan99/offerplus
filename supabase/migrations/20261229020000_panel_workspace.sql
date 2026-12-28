-- A version-only confirmation can point at an inferred event. It is not proof of a file.
ALTER TABLE public.resume_confirmations ADD COLUMN IF NOT EXISTS confirmed_file_event uuid;

CREATE OR REPLACE FUNCTION public.clear_obsolete_file_choice() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF NEW.confirmed_file_event IS DISTINCT FROM NEW.event_id THEN
    NEW.confirmed_file_event := NULL;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.clear_obsolete_file_choice() FROM PUBLIC,anon,authenticated;
-- Alphabetically after preserve_confirmation, which may choose a legacy event.
CREATE OR REPLACE TRIGGER reset_obsolete_file BEFORE INSERT OR UPDATE ON public.resume_confirmations
  FOR EACH ROW EXECUTE FUNCTION public.clear_obsolete_file_choice();

-- Lock the same application as record_resume_submission. A retry can observe its
-- own success, but it cannot replace a different, more recent confirmation.
CREATE OR REPLACE FUNCTION public.confirm_original_event(
  p_owner uuid, p_application bigint, p_event uuid, p_version uuid, p_checksum text, p_previous uuid
) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE prior uuid;
BEGIN
  PERFORM FROM public.applications WHERE user_id=auth.uid() AND user_id=p_owner
    AND id=p_application AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  PERFORM FROM public.resume_events WHERE user_id=p_owner AND application_id=p_application
    AND id=p_event AND kind='employer' AND version_id=p_version AND document IS NOT NULL
    AND occurred_on <= current_date AND checksum=p_checksum AND encode(sha256(document),'hex')=p_checksum
    FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Original unavailable'; END IF;
  SELECT event_id INTO prior FROM public.resume_confirmations
    WHERE user_id=p_owner AND application_id=p_application FOR UPDATE;
  IF prior IS DISTINCT FROM p_previous AND prior IS DISTINCT FROM p_event THEN
    RAISE unique_violation USING MESSAGE='Confirmation changed';
  END IF;
  INSERT INTO public.resume_confirmations(user_id,application_id,resume_version_id,event_id,confirmed_file_event)
    VALUES(p_owner,p_application,p_version,p_event,p_event)
    ON CONFLICT(application_id) DO UPDATE SET resume_version_id=p_version,event_id=p_event,confirmed_file_event=p_event
      WHERE resume_confirmations.user_id=p_owner AND (resume_confirmations.event_id IS NOT DISTINCT FROM p_previous
        OR resume_confirmations.event_id=p_event);
  IF NOT FOUND THEN RAISE unique_violation USING MESSAGE='Confirmation changed'; END IF;
  RETURN p_event;
END $$;
REVOKE ALL ON FUNCTION public.confirm_original_event(uuid,bigint,uuid,uuid,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.confirm_original_event(uuid,bigint,uuid,uuid,text,uuid) TO authenticated;

-- Grant IDs are not bearer credentials. The web user must own both the
-- active extension grant and exactly one live opportunity.
CREATE OR REPLACE FUNCTION public.verify_chrome_panel(
  p_owner uuid, p_grant uuid, p_redirect text, p_application bigint, p_saved uuid
) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT auth.uid() IS NOT NULL AND auth.uid()=p_owner AND num_nonnulls(p_application,p_saved)=1
    AND EXISTS (SELECT FROM public.extension_grants WHERE user_id=p_owner AND id=p_grant
      AND redirect_uri=p_redirect AND expires_at>now() AND token_hash IS NOT NULL
      AND 'resume_panel:read'=ANY(scopes))
    AND (EXISTS (SELECT FROM public.applications a
      WHERE a.user_id=p_owner AND a.id=p_application AND a.deleted_at IS NULL
        AND NOT EXISTS (SELECT FROM public.applications other
          WHERE other.user_id=p_owner AND other.id<>a.id AND other.deleted_at IS NULL
            AND (public.posting_key(other.job_link)=public.posting_key(a.job_link)
              OR EXISTS (SELECT FROM public.saved_jobs s WHERE s.user_id=p_owner AND s.application_id=a.id
                AND s.identity_key=public.posting_key(other.job_link)))))
      OR EXISTS (SELECT FROM public.saved_jobs s
        WHERE s.user_id=p_owner AND s.id=p_saved AND s.application_id IS NULL
          AND NOT EXISTS (SELECT FROM public.applications a WHERE a.user_id=p_owner AND a.deleted_at IS NULL
            AND public.posting_key(a.job_link)=s.identity_key)))
$$;
REVOKE ALL ON FUNCTION public.verify_chrome_panel(uuid,uuid,text,bigint,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.verify_chrome_panel(uuid,uuid,text,bigint,uuid) TO authenticated;
