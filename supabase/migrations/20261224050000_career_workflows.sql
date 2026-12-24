-- Private reviewed data. Keep mutable drafts separate from immutable snapshots.
CREATE TABLE IF NOT EXISTS public.career_libraries (
  user_id uuid PRIMARY KEY REFERENCES auth.users ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 0),
  content jsonb NOT NULL CHECK (content @> '{"schema":1}' AND octet_length(content::text) <= 2000000)
);
ALTER TABLE public.resume_versions ADD COLUMN IF NOT EXISTS role_profile text;
ALTER TABLE public.resume_versions ADD COLUMN IF NOT EXISTS archived_at timestamptz;
GRANT UPDATE (archived_at) ON public.resume_versions TO authenticated;
DROP POLICY IF EXISTS archive_own_resume ON public.resume_versions;
CREATE POLICY archive_own_resume ON public.resume_versions FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

-- The private bytea column and snapshot commit together. Do not include it in timeline reads.
CREATE TABLE IF NOT EXISTS public.resume_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  application_id bigint NOT NULL,
  action_id uuid NOT NULL DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('recruiter','employer')),
  occurred_on date,
  method text NOT NULL CHECK (length(trim(method)) BETWEEN 1 AND 200),
  requisition text,
  employer text NOT NULL,
  role text NOT NULL,
  description text NOT NULL CHECK (length(description) <= 20000),
  version_id uuid,
  version_name text NOT NULL,
  role_profile text,
  resume_text text NOT NULL CHECK (length(resume_text) BETWEEN 1 AND 20000),
  file_name text,
  document bytea CHECK (octet_length(document) BETWEEN 1 AND 5242880),
  checksum text GENERATED ALWAYS AS (encode(sha256(document),'hex')) STORED,
  correction text,
  outcome text,
  outcome_source text,
  referred boolean,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, action_id),
  CHECK ((file_name IS NULL) = (document IS NULL)),
  FOREIGN KEY (application_id,user_id) REFERENCES public.applications(id,user_id) ON DELETE CASCADE,
  FOREIGN KEY (version_id,user_id) REFERENCES public.resume_versions(id,user_id) ON DELETE SET NULL (version_id)
);
CREATE INDEX IF NOT EXISTS resume_event_history ON public.resume_events(user_id,application_id,created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS referral_identity ON public.referral_requests(id,user_id);
CREATE TABLE IF NOT EXISTS public.referral_resumes (
  request_id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  saved_job_id uuid,
  application_id bigint,
  version_id uuid NOT NULL,
  shared_on date,
  CHECK (num_nonnulls(saved_job_id,application_id) = 1),
  FOREIGN KEY (request_id,user_id) REFERENCES public.referral_requests(id,user_id) ON DELETE CASCADE,
  FOREIGN KEY (version_id,user_id) REFERENCES public.resume_versions(id,user_id),
  FOREIGN KEY (saved_job_id,user_id) REFERENCES public.saved_jobs(id,user_id) ON DELETE CASCADE,
  FOREIGN KEY (application_id,user_id) REFERENCES public.applications(id,user_id) ON DELETE CASCADE
);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['career_libraries','resume_events','referral_resumes'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated',t);
    EXECUTE format('GRANT SELECT, INSERT, DELETE ON public.%I TO authenticated',t);
    EXECUTE format('DROP POLICY IF EXISTS owner_only ON public.%I',t);
    EXECUTE format('CREATE POLICY owner_only ON public.%I FOR ALL TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()))',t);
  END LOOP;
END $$;
GRANT UPDATE ON public.career_libraries, public.referral_resumes TO authenticated;
GRANT UPDATE (occurred_on, method, requisition, correction, outcome, outcome_source, referred) ON public.resume_events TO authenticated;

-- Snapshot the current confirmation, including the inherited bookmark description.
CREATE OR REPLACE FUNCTION public.capture_confirmation() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.resume_version_id = NEW.resume_version_id THEN RETURN NEW; END IF;
  INSERT INTO public.resume_events (user_id,application_id,kind,occurred_on,method,employer,role,
      description,version_id,version_name,role_profile,resume_text)
    SELECT a.user_id,a.id,'employer',current_date,'Resume confirmation',coalesce(a.company_name,a.company_link,''),coalesce(a.job_title,''),
      coalesce(o.description,(SELECT x.description FROM public.saved_jobs s JOIN public.resume_opportunities x
        ON x.saved_job_id=s.id AND x.user_id=s.user_id WHERE s.user_id=a.user_id AND s.application_id=a.id
        ORDER BY s.created_at DESC LIMIT 1),''),v.id,v.name,v.role_profile,v.resume_text
    FROM public.applications a JOIN public.resume_versions v ON v.user_id=a.user_id AND v.id=NEW.resume_version_id
    LEFT JOIN public.resume_opportunities o ON o.application_id=a.id AND o.user_id=a.user_id
    WHERE a.id=NEW.application_id AND a.user_id=NEW.user_id;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.capture_confirmation() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE TRIGGER preserve_confirmation AFTER INSERT OR UPDATE ON public.resume_confirmations
  FOR EACH ROW EXECUTE FUNCTION public.capture_confirmation();

-- There is no reliable historical date or description for a legacy confirmation.
INSERT INTO public.resume_events (user_id,application_id,action_id,kind,method,employer,role,
  description,version_id,version_name,role_profile,resume_text)
SELECT a.user_id,a.id,('00000000-0000-0000-'||right(lpad(to_hex(a.id),16,'0'),16))::uuid,'employer','Legacy confirmation',coalesce(a.company_name,a.company_link,''),coalesce(a.job_title,''),
  '',v.id,v.name,v.role_profile,v.resume_text
FROM public.resume_confirmations c JOIN public.applications a ON a.id=c.application_id AND a.user_id=c.user_id
JOIN public.resume_versions v ON v.id=c.resume_version_id AND v.user_id=c.user_id
ON CONFLICT (user_id,action_id) DO NOTHING;

-- The caller of this internal entry point must be the validated extension or web wrapper.
CREATE OR REPLACE FUNCTION public.tailor_posting(owner_id uuid,link text,company text,title text,platform text,reviewed text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE history jsonb; bookmark uuid; target bigint;
BEGIN
  IF owner_id IS NULL OR link !~ '^https://' OR length(link)>2000 OR length(trim(company)) NOT BETWEEN 1 AND 300
    OR length(trim(title)) NOT BETWEEN 1 AND 300 OR length(reviewed)>20000 THEN RAISE EXCEPTION 'Invalid listing'; END IF;
  history := public.posting_history(owner_id,link,company,title);
  target := (history->>'application_id')::bigint;
  IF target IS NULL THEN
    bookmark := (history->>'saved_id')::uuid;
    IF bookmark IS NULL THEN
      bookmark := (public.save_posting(owner_id,link,company,title,platform)).id;
    END IF;
    IF nullif(trim(reviewed),'') IS NOT NULL THEN
      INSERT INTO public.resume_opportunities(user_id,saved_job_id,description) VALUES(owner_id,bookmark,reviewed)
        ON CONFLICT (saved_job_id) DO UPDATE SET description=excluded.description;
    END IF;
    RETURN jsonb_build_object('savedJobId',bookmark);
  END IF;
  IF nullif(trim(reviewed),'') IS NOT NULL THEN
    INSERT INTO public.resume_opportunities(user_id,application_id,description) VALUES(owner_id,target,reviewed)
      ON CONFLICT (application_id) DO UPDATE SET description=excluded.description;
  END IF;
  RETURN jsonb_build_object('applicationId',target);
END $$;
REVOKE ALL ON FUNCTION public.tailor_posting(uuid,text,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tailor_posting(uuid,text,text,text,text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.tailor_listing(expected_owner uuid,link text,company text,title text,reviewed text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM expected_owner THEN RAISE EXCEPTION 'Account changed'; END IF;
  RETURN public.tailor_posting(auth.uid(),link,company,title,'Job Postings',reviewed);
END $$;
REVOKE ALL ON FUNCTION public.tailor_listing(uuid,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tailor_listing(uuid,text,text,text,text) TO authenticated;
