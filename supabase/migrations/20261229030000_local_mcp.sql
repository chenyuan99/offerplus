-- Only authenticated website RPCs can consent or commit. The Edge Function
-- resolves an opaque local credential via a separate service-only surface.
CREATE TABLE IF NOT EXISTS public.mcp_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  challenge text NOT NULL UNIQUE CHECK (challenge ~ '^[a-f0-9]{64}$'),
  scopes text[] NOT NULL CHECK (scopes <@ ARRAY['applications','snapshots','receipts']),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '5 minutes',
  activated boolean NOT NULL DEFAULT false,
  revoked boolean NOT NULL DEFAULT false,
  UNIQUE (user_id,id)
);

CREATE TABLE IF NOT EXISTS public.mcp_requests (
  user_id uuid NOT NULL,
  action_id uuid NOT NULL,
  connection_id uuid NOT NULL,
  operation text NOT NULL,
  fingerprint bytea NOT NULL,
  payload jsonb,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '10 minutes',
  outcome jsonb NOT NULL DEFAULT '{"state":"pending"}',
  PRIMARY KEY(user_id,action_id),
  FOREIGN KEY (user_id,connection_id) REFERENCES public.mcp_connections(user_id,id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS mcp_pending_reviews ON public.mcp_requests(connection_id,expires_at)
  WHERE payload IS NOT NULL;

ALTER TABLE public.mcp_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mcp_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mcp_connections,public.mcp_requests FROM PUBLIC,anon,authenticated;
GRANT SELECT,UPDATE ON public.mcp_connections TO service_role;
GRANT SELECT,INSERT,UPDATE ON public.mcp_requests TO service_role;

CREATE OR REPLACE FUNCTION public.mcp_pair(p_expected uuid,p_challenge text,p_scopes text[],p_allow boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE connection uuid;
BEGIN
  IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM p_expected OR p_allow IS NULL THEN
    RAISE EXCEPTION 'Check the signed-in account';
  END IF;
  INSERT INTO public.mcp_connections(user_id,challenge,scopes,revoked)
    VALUES(auth.uid(),p_challenge,p_scopes,NOT p_allow) RETURNING id INTO connection;
  RETURN CASE WHEN p_allow THEN connection END;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Start a fresh connection';
END $$;

-- Never accept a challenge as authorization. The Edge Function hashes the
-- bearer itself. Activation requires the corresponding public approval ID.
CREATE OR REPLACE FUNCTION public.mcp_session(p_hash text,p_action text,p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE c public.mcp_connections;
BEGIN
  SELECT * INTO c FROM public.mcp_connections WHERE challenge=p_hash
    AND NOT revoked AND expires_at>clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF p_action='activate' AND c.id=p_id AND NOT c.activated THEN
    UPDATE public.mcp_connections SET activated=true, expires_at=now()+interval '7 days'
      WHERE id=c.id RETURNING * INTO c;
  ELSIF p_action='disconnect' AND c.activated THEN
    UPDATE public.mcp_connections SET revoked=true WHERE id=c.id;
    UPDATE public.mcp_requests SET payload=NULL,outcome='{"state":"denied"}'
      WHERE connection_id=c.id AND payload IS NOT NULL;
    RETURN '{"revoked":true}'::jsonb;
  ELSIF p_action IS DISTINCT FROM 'check' OR NOT c.activated THEN
    RETURN NULL;
  END IF;
  RETURN (SELECT to_jsonb(grant_info) FROM (SELECT c.id,c.user_id,c.scopes,c.expires_at) AS grant_info);
END $$;

CREATE OR REPLACE FUNCTION public.mcp_disconnect(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  UPDATE public.mcp_connections SET revoked=true WHERE id=p_id AND user_id=auth.uid();
  UPDATE public.mcp_requests SET payload=NULL,outcome='{"state":"denied"}'
    WHERE connection_id=p_id AND user_id=auth.uid() AND payload IS NOT NULL;
END $$;

--= openspec/changes/connect-local-mcp/specs/local-mcp-connection/spec.md#requirement-write-approval
--# Each paired mutation SHALL require owner approval of the exact request and preserve its result on identical retries.
CREATE OR REPLACE FUNCTION public.mcp_propose(p_connection uuid,p_key uuid,p_operation text,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
  c public.mcp_connections;
  r public.mcp_requests;
  permission text := CASE
    WHEN p_operation IN ('create_application','update_application') THEN 'applications'
    WHEN p_operation='save_resume_version' THEN 'snapshots'
    WHEN p_operation='record_resume_submission' THEN 'receipts' END;
  digest bytea := sha256(convert_to(jsonb_build_array(p_operation,p_payload)::text,'UTF8'));
BEGIN
  SELECT * INTO c FROM public.mcp_connections WHERE id=p_connection AND activated
    AND NOT revoked AND expires_at>clock_timestamp() FOR UPDATE;
  IF NOT FOUND OR (permission=ANY(c.scopes)) IS NOT TRUE OR p_payload IS NULL THEN RETURN NULL; END IF;
  -- Bound outstanding reviews and discard expired text before accepting more.
  UPDATE public.mcp_requests SET payload=NULL,outcome='{"state":"expired"}'
    WHERE connection_id=c.id AND payload IS NOT NULL AND expires_at<=clock_timestamp();
  IF NOT EXISTS (SELECT FROM public.mcp_requests WHERE user_id=c.user_id AND action_id=p_key)
    AND (SELECT count(*) FROM public.mcp_requests WHERE connection_id=c.id AND payload IS NOT NULL)>=20 THEN
    RETURN '{"state":"review_queue_full"}'::jsonb;
  END IF;
  -- Retain the outcome across reconnects. A pending request never migrates
  -- to a different connection or grants a replacement new write authority.
  INSERT INTO public.mcp_requests(user_id,action_id,connection_id,operation,fingerprint,payload)
    VALUES(c.user_id,p_key,c.id,p_operation,digest,p_payload)
    ON CONFLICT(user_id,action_id) DO NOTHING;
  SELECT * INTO STRICT r FROM public.mcp_requests WHERE user_id=c.user_id AND action_id=p_key FOR UPDATE;
  IF digest<>r.fingerprint THEN RETURN '{"state":"conflict"}'::jsonb; END IF;
  IF r.payload IS NOT NULL AND (r.expires_at<=clock_timestamp() OR r.connection_id<>c.id) THEN
    RETURN '{"state":"expired_or_other_connection"}'::jsonb;
  END IF;
  RETURN r.outcome;
END $$;

-- Show the current job and exact immutable version to the owner only.
-- A changed target invalidates a stale browser confirmation.
CREATE OR REPLACE FUNCTION public.mcp_target(body jsonb)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT jsonb_build_object('company',a.company_name,'title',a.job_title,
    'updated_at',a.updated_at,'version',v.name,'resume_text',v.resume_text,
    'current',CASE WHEN v.id IS NOT NULL THEN public.get_resume_submission(a.user_id,a.id) END)
  FROM jsonb_to_record(body) AS target(application_id bigint,version_id uuid)
  JOIN public.applications a ON a.id=target.application_id
  LEFT JOIN public.resume_versions v ON v.user_id=a.user_id AND v.id=target.version_id
  WHERE a.user_id=auth.uid() AND a.deleted_at IS NULL
    AND (NOT body ? 'version_id' OR v.id IS NOT NULL)
$$;
REVOKE ALL ON FUNCTION public.mcp_target(jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.mcp_dashboard(p_expected uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM p_expected THEN
    RAISE EXCEPTION 'Check the signed-in account';
  END IF;
  UPDATE public.mcp_requests r SET payload=NULL,outcome='{"state":"expired"}'
    FROM public.mcp_connections c WHERE r.user_id=auth.uid() AND c.id=r.connection_id
      AND r.payload IS NOT NULL AND (r.expires_at<=now() OR c.revoked OR c.expires_at<=now());
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id',c.id,'scopes',c.scopes,'expires_at',c.expires_at,'activated',c.activated,
      'requests',coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id',r.action_id,'operation',r.operation,'payload',r.payload,'expires_at',r.expires_at,
        'target',public.mcp_target(r.payload)) ORDER BY r.expires_at)
        FROM public.mcp_requests r
        WHERE r.connection_id=c.id AND r.payload IS NOT NULL),'[]'::jsonb)
    ) ORDER BY c.created_at DESC)
    FROM public.mcp_connections c WHERE c.user_id=auth.uid() AND NOT c.revoked AND c.expires_at>now()),'[]'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.mcp_decide(p_connection uuid,p_key uuid,p_allow boolean,p_target jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  owner_id uuid := auth.uid();
  application_key constant text := 'application_id';
  r public.mcp_requests;
  body jsonb;
  app_id bigint;
  version_id uuid;
  result jsonb;
BEGIN
  PERFORM FROM public.mcp_connections WHERE user_id=owner_id AND id=p_connection AND activated
    AND NOT revoked AND expires_at>clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reconnect'; END IF;
  SELECT * INTO STRICT r FROM public.mcp_requests WHERE user_id=owner_id AND action_id=p_key
    AND connection_id=p_connection FOR UPDATE;
  IF r.payload IS NULL THEN RETURN r.outcome; END IF;
  body := r.payload;
  IF p_allow IS TRUE AND r.expires_at>clock_timestamp() AND body ? application_key THEN
    SELECT t.application_id,t.version_id INTO app_id,version_id
      FROM jsonb_to_record(body) AS t(application_id bigint,version_id uuid);
    PERFORM FROM public.applications WHERE user_id=owner_id AND id=app_id
      AND deleted_at IS NULL FOR UPDATE;
    IF NOT FOUND OR p_target IS NULL OR public.mcp_target(body) IS DISTINCT FROM p_target THEN
      RAISE EXCEPTION 'Check the current application and version';
    END IF;
  END IF;
  IF r.expires_at<=clock_timestamp() OR p_allow IS NOT TRUE THEN
    result := jsonb_build_object('state','denied');
  ELSIF r.operation='save_resume_version' THEN
    INSERT INTO public.resume_versions(user_id,name,resume_text)
      VALUES(owner_id,body->>'name',body->>'resume_text') RETURNING id INTO version_id;
    result := jsonb_build_object('version_id',version_id);
  ELSIF r.operation='record_resume_submission' THEN
    result := public.record_resume_submission(owner_id,app_id,version_id,p_key,
      (body->>'occurred_on')::date,body->>'method',body->>'requisition',true);
    IF result IS NULL THEN RAISE EXCEPTION 'Application or version unavailable'; END IF;
    result := jsonb_build_object(application_key,app_id,'recorded_event_id',result->'recorded_event_id');
  ELSE
    PERFORM set_config('request.headers','{"x-offerplus-source":"local-mcp"}',true);
    IF r.operation='create_application' THEN
      INSERT INTO public.applications(user_id,company_name,job_title,job_link,company_link,status,date_applied,notes)
        VALUES(owner_id,body->>'company_name',body->>'job_title',body->>'job_link',body->>'company_link',
          body->>'status',(body->>'date_applied')::timestamptz,body->>'notes') RETURNING id INTO app_id;
    ELSIF r.operation='update_application' THEN
      body := body->'updates';
      UPDATE public.applications SET company_name=coalesce(body->>'company_name',company_name),
        job_title=coalesce(body->>'job_title',job_title),job_link=coalesce(body->>'job_link',job_link),
        company_link=coalesce(body->>'company_link',company_link),status=coalesce(body->>'status',status),
        date_applied=coalesce((body->>'date_applied')::timestamptz,date_applied),
        notes=coalesce(body->>'notes',notes),updated_at=now()
        WHERE user_id=owner_id AND id=app_id AND deleted_at IS NULL;
      IF NOT FOUND THEN RAISE EXCEPTION 'Application unavailable'; END IF;
    ELSE
      RAISE EXCEPTION 'Unknown operation';
    END IF;
    result := jsonb_build_object(application_key,app_id);
  END IF;
  result := jsonb_build_object('state','approved') || result;
  UPDATE public.mcp_requests SET payload=NULL,outcome=result WHERE user_id=owner_id AND action_id=p_key;
  RETURN result;
END $$;

REVOKE ALL ON FUNCTION public.mcp_pair(uuid,text,text[],boolean),public.mcp_dashboard(uuid),
  public.mcp_disconnect(uuid),public.mcp_decide(uuid,uuid,boolean,jsonb),
  public.mcp_session(text,text,uuid),public.mcp_propose(uuid,uuid,text,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.mcp_pair(uuid,text,text[],boolean),public.mcp_dashboard(uuid),
  public.mcp_disconnect(uuid),public.mcp_decide(uuid,uuid,boolean,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mcp_session(text,text,uuid),public.mcp_propose(uuid,uuid,text,jsonb)
  TO service_role;
