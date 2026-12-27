-- The pointer identifies an event, not just text that may have been sent several times.
ALTER TABLE public.resume_confirmations ADD COLUMN IF NOT EXISTS event_id uuid;
-- Timeline corrections can change date, method and requisition. Keep an immutable
-- fingerprint of the submitted request, excluding the original bytes themselves.
ALTER TABLE public.resume_events ADD COLUMN IF NOT EXISTS receipt_hash bytea
  CHECK (octet_length(receipt_hash)=32);
CREATE UNIQUE INDEX IF NOT EXISTS resume_event_identity
  ON public.resume_events(id,user_id,application_id,version_id);
ALTER TABLE public.resume_confirmations DROP CONSTRAINT IF EXISTS confirmed_event;
ALTER TABLE public.resume_confirmations ADD CONSTRAINT confirmed_event
  FOREIGN KEY (event_id,user_id,application_id,resume_version_id)
  REFERENCES public.resume_events(id,user_id,application_id,version_id) ON DELETE CASCADE;

DROP TRIGGER IF EXISTS preserve_confirmation ON public.resume_confirmations;
-- Do not guess which file was sent or remove any old history.
UPDATE public.resume_confirmations c SET event_id = x.id
FROM (
  SELECT user_id,application_id,version_id,(array_agg(id))[1] AS id
  FROM public.resume_events WHERE kind <> 'recruiter'
  GROUP BY user_id,application_id,version_id HAVING count(*)=1
) x WHERE c.event_id IS NULL AND c.application_id=x.application_id
  AND c.user_id=x.user_id AND c.resume_version_id=x.version_id;

CREATE OR REPLACE FUNCTION public.capture_confirmation() RETURNS trigger LANGUAGE plpgsql
SECURITY INVOKER SET search_path = '' AS $$
DECLARE employer_kind CONSTANT text := 'employer';
BEGIN
  IF TG_OP='UPDATE' AND NEW.resume_version_id<>OLD.resume_version_id
    AND NEW.event_id IS NOT DISTINCT FROM OLD.event_id THEN
    NEW.event_id := NULL;
  END IF;
  IF NEW.event_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT FROM public.resume_events WHERE id=NEW.event_id AND kind=employer_kind
      AND user_id=NEW.user_id AND application_id=NEW.application_id AND version_id=NEW.resume_version_id) THEN
      RAISE EXCEPTION 'Submission unavailable';
    END IF;
    RETURN NEW;
  END IF;

  PERFORM FROM public.applications WHERE id=NEW.application_id AND user_id=NEW.user_id
    AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE insufficient_privilege USING MESSAGE='Application unavailable'; END IF;
  -- Version-only web confirmations prefer actual history over legacy bookkeeping.
  SELECT id INTO NEW.event_id FROM public.resume_events
    WHERE user_id=NEW.user_id AND application_id=NEW.application_id
      AND version_id=NEW.resume_version_id AND kind=employer_kind
    ORDER BY (method IN ('Resume confirmation','Legacy confirmation') AND document IS NULL),
      occurred_on DESC NULLS LAST, created_at DESC, id DESC LIMIT 1;
  IF FOUND THEN RETURN NEW; END IF;

  INSERT INTO public.resume_events (user_id,application_id,occurred_on,method,employer,role,
      description,version_id,version_name,role_profile,resume_text)
    SELECT a.user_id,a.id,current_date,'Resume confirmation',coalesce(a.company_name,a.company_link,''),coalesce(a.job_title,''),
      coalesce(o.description,(SELECT x.description FROM public.saved_jobs s JOIN public.resume_opportunities x
        ON x.saved_job_id=s.id AND x.user_id=s.user_id WHERE s.user_id=a.user_id AND s.application_id=a.id
        ORDER BY s.created_at DESC LIMIT 1),''),v.id,v.name,v.role_profile,v.resume_text
    FROM public.applications a JOIN public.resume_versions v ON v.user_id=a.user_id AND v.id=NEW.resume_version_id
    LEFT JOIN public.resume_opportunities o ON o.application_id=a.id AND o.user_id=a.user_id
    WHERE a.id=NEW.application_id AND a.user_id=NEW.user_id AND a.deleted_at IS NULL
    RETURNING id INTO NEW.event_id;
  RETURN NEW;
END $$;
CREATE TRIGGER preserve_confirmation BEFORE INSERT OR UPDATE ON public.resume_confirmations
  FOR EACH ROW EXECUTE FUNCTION public.capture_confirmation();

-- Check new originals from all clients without expanding archives or touching legacy bytes.
CREATE OR REPLACE FUNCTION public.validate_resume_original() RETURNS trigger LANGUAGE plpgsql
SET search_path = '' AS $$
BEGIN
  IF NEW.document IS NULL AND NEW.file_name IS NULL THEN RETURN NEW; END IF;
  IF NEW.document IS NULL OR NEW.file_name IS NULL OR octet_length(NEW.document) NOT BETWEEN 1 AND 5242880
    OR length(NEW.file_name) NOT BETWEEN 5 AND 255 OR NEW.file_name ~ '[[:cntrl:]/\\]'
    OR NEW.file_name <> btrim(NEW.file_name) THEN
    RAISE EXCEPTION 'Invalid original';
  END IF;
  IF NEW.file_name ~* '^.+\.pdf$' AND substring(NEW.document FROM 1 FOR 5)='%PDF-'::bytea
    AND position('%%EOF'::bytea IN substring(NEW.document FROM greatest(1,octet_length(NEW.document)-1023)))>0
    AND position('endobj'::bytea IN NEW.document)>0 THEN RETURN NEW; END IF;
  IF NEW.file_name ~* '^.+\.docx$' AND substring(NEW.document FROM 1 FOR 4)=decode('504b0304','hex')
    AND position(decode('504b0102','hex') IN NEW.document)>0
    AND position(decode('504b0506','hex') IN substring(NEW.document FROM greatest(1,octet_length(NEW.document)-65556)))>0
    AND position('[Content_Types].xml'::bytea IN NEW.document)>0
    AND position('word/document.xml'::bytea IN NEW.document)>0 THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Choose a PDF or DOCX';
END $$;
REVOKE ALL ON FUNCTION public.validate_resume_original() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE TRIGGER validate_original BEFORE INSERT OR UPDATE OF document,file_name ON public.resume_events
  FOR EACH ROW EXECUTE FUNCTION public.validate_resume_original();

-- Service role is used only by the API after resolving a personal key. JWT calls also run under RLS.
CREATE OR REPLACE FUNCTION public.get_resume_submission(p_owner uuid,p_application bigint)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT jsonb_build_object('application_id',a.id,'linked_version_id',l.resume_version_id,
    'submission',CASE WHEN c.application_id IS NOT NULL THEN jsonb_build_object(
      'version_id',c.resume_version_id,'event_id',c.event_id,'idempotency_key',e.action_id,
      'occurred_on',e.occurred_on,'method',e.method,'requisition',e.requisition,
      'file_name',e.file_name,'sha256',e.checksum,
      'provenance',CASE WHEN e.checksum IS NOT NULL THEN 'original' ELSE 'text_only' END) END)
  FROM public.applications a
  LEFT JOIN public.application_resume_versions l ON l.application_id=a.id AND l.user_id=a.user_id
  LEFT JOIN public.resume_confirmations c ON c.application_id=a.id AND c.user_id=a.user_id
  LEFT JOIN public.resume_events e ON e.id=c.event_id AND e.user_id=a.user_id
  WHERE a.id=p_application AND a.user_id=p_owner AND a.deleted_at IS NULL
    AND (current_user='service_role' OR p_owner=auth.uid())
$$;

--= openspec/changes/confirm-resume-submissions/specs/resume-submissions/spec.md#requirement-receipt-recording
--# The system SHALL atomically link and confirm one owned employer event per authorized receipt key and return its date and verified original checksum when available.
CREATE OR REPLACE FUNCTION public.record_resume_submission(p_owner uuid,p_application bigint,
  p_version uuid,p_key uuid,p_date date,p_method text,p_requisition text,p_confirm boolean,
  p_filename text DEFAULT NULL,p_base64 text DEFAULT NULL,p_sha256 text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  artifact bytea;
  receipt uuid;
  digest text;
  fingerprint bytea;
BEGIN
  IF p_confirm IS NOT TRUE OR p_key IS NULL OR p_date IS NULL OR NOT isfinite(p_date) OR p_date>current_date
    OR p_method IS NULL OR length(btrim(p_method)) NOT BETWEEN 1 AND 200
    OR p_requisition IS NULL OR length(btrim(p_requisition)) NOT BETWEEN 1 AND 200
    OR num_nonnulls(p_filename,p_base64,p_sha256) NOT IN (0,3) THEN
    RAISE EXCEPTION 'Invalid submission';
  END IF;
  PERFORM FROM public.applications WHERE id=p_application AND user_id=p_owner AND deleted_at IS NULL
    AND (current_user='service_role' OR p_owner=auth.uid()) FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (SELECT FROM public.resume_versions WHERE id=p_version AND user_id=p_owner)
    THEN RETURN NULL; END IF;
  IF p_base64 IS NOT NULL THEN
    IF octet_length(p_base64)>6990508 OR p_sha256 !~ '^[0-9a-f]{64}$' THEN
      RAISE EXCEPTION 'Invalid original';
    END IF;
    artifact := decode(p_base64,'base64');
    IF encode(sha256(artifact),'hex')<>p_sha256 THEN RAISE EXCEPTION 'Checksum mismatch'; END IF;
  END IF;

  fingerprint := sha256(convert_to(jsonb_build_array(p_application,p_version,p_date,p_method,
    p_requisition,p_filename,p_sha256)::text,'UTF8'));
  SELECT id INTO receipt FROM public.resume_events WHERE user_id=p_owner AND action_id=p_key
    AND application_id=p_application AND version_id=p_version AND kind='employer'
    AND receipt_hash=fingerprint;
  IF FOUND THEN
    -- A late retry must never overwrite a newer confirmation, unconfirmation or draft.
    RETURN public.get_resume_submission(p_owner,p_application) || jsonb_build_object('recorded_event_id',receipt);
  END IF;
  IF EXISTS (SELECT FROM public.resume_events WHERE user_id=p_owner AND action_id=p_key) THEN
    RAISE unique_violation USING MESSAGE='Receipt key already used';
  END IF;

  INSERT INTO public.resume_events(user_id,application_id,action_id,version_id,version_name,role_profile,
    resume_text,employer,role,description,occurred_on,method,requisition,file_name,document,receipt_hash)
  SELECT p_owner,a.id,p_key,v.id,v.name,v.role_profile,v.resume_text,coalesce(a.company_name,a.company_link,''),
    coalesce(a.job_title,''),coalesce(o.description,(SELECT x.description FROM public.saved_jobs s
      JOIN public.resume_opportunities x ON x.saved_job_id=s.id AND x.user_id=s.user_id
      WHERE s.user_id=p_owner AND s.application_id=a.id ORDER BY s.created_at DESC LIMIT 1),''),
    p_date,p_method,p_requisition,p_filename,artifact,fingerprint
  FROM public.applications a JOIN public.resume_versions v ON v.user_id=a.user_id AND v.id=p_version
  LEFT JOIN public.resume_opportunities o ON o.application_id=a.id AND o.user_id=a.user_id
  WHERE a.id=p_application AND a.user_id=p_owner
  RETURNING id,checksum INTO STRICT receipt,digest;
  IF digest IS DISTINCT FROM p_sha256 THEN RAISE EXCEPTION 'Checksum mismatch'; END IF;

  INSERT INTO public.application_resume_versions(application_id,user_id,resume_version_id)
    VALUES(p_application,p_owner,p_version)
    ON CONFLICT(application_id) DO UPDATE SET resume_version_id=p_version,linked_at=now(),
      similarity_score=NULL,keyword_coverage=NULL
    WHERE application_resume_versions.user_id=p_owner AND application_resume_versions.resume_version_id<>p_version;
  INSERT INTO public.resume_confirmations(application_id,user_id,resume_version_id,event_id)
    VALUES(p_application,p_owner,p_version,receipt)
    ON CONFLICT(application_id) DO UPDATE SET resume_version_id=p_version,event_id=receipt
    WHERE resume_confirmations.user_id=p_owner;
  RETURN public.get_resume_submission(p_owner,p_application) || jsonb_build_object('recorded_event_id',receipt);
END $$;

REVOKE ALL ON FUNCTION public.get_resume_submission(uuid,bigint),
  public.record_resume_submission(uuid,bigint,uuid,uuid,date,text,text,boolean,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_resume_submission(uuid,bigint),
  public.record_resume_submission(uuid,bigint,uuid,uuid,date,text,text,boolean,text,text,text) TO authenticated,service_role;
