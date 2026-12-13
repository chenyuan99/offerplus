-- Only the Edge Function can issue or exchange credentials. Store digests only.
CREATE TABLE IF NOT EXISTS public.extension_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  redirect_uri text NOT NULL,
  challenge text NOT NULL,
  code_hash text UNIQUE,
  token_hash text UNIQUE,
  scopes text[] NOT NULL,
  expires_at timestamptz NOT NULL,
  CHECK (num_nonnulls(code_hash, token_hash) = 1)
);
ALTER TABLE public.extension_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.extension_grants FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.extension_grants TO service_role;

CREATE OR REPLACE FUNCTION public.revoke_chrome_grants()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM public.extension_grants WHERE user_id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.revoke_chrome_grants() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_chrome_grants() TO authenticated;

--= openspec/changes/add-chrome-extension/specs/chrome-extension/spec.md#requirement-private-bookmarks
--# The system SHALL save one private bookmark per owner and job identity without creating an application.
CREATE TABLE IF NOT EXISTS public.saved_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  company_name text NOT NULL CHECK (length(company_name) BETWEEN 1 AND 300),
  job_title text NOT NULL CHECK (length(job_title) BETWEEN 1 AND 300),
  job_url text NOT NULL CHECK (job_url LIKE 'https://%' AND length(job_url) <= 2000),
  source text NOT NULL,
  identity_key text NOT NULL,
  application_id bigint REFERENCES public.applications(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- This is the sole conflict target for concurrent saves, including identical URLs.
  UNIQUE (user_id, identity_key)
);
-- Remove the redundant URL constraint on databases that ran the earlier preview.
ALTER TABLE public.saved_jobs DROP CONSTRAINT IF EXISTS saved_jobs_user_id_job_url_key;
ALTER TABLE public.saved_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.saved_jobs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.saved_jobs TO authenticated;
GRANT ALL ON public.saved_jobs TO service_role;
DROP POLICY IF EXISTS read_bookmarks ON public.saved_jobs;
CREATE POLICY read_bookmarks ON public.saved_jobs FOR SELECT TO authenticated USING (user_id = auth.uid());

-- Normalize historical tracker links as well as new saves. Preserve unknown query keys.
CREATE OR REPLACE FUNCTION public.posting_key(link text)
RETURNS text LANGUAGE plpgsql IMMUTABLE STRICT SET search_path = '' AS $$
DECLARE
  base text := split_part(split_part(link, '#', 1), '?', 1);
  query_string text := split_part(split_part(link, '#', 1), '?', 2);
  parts text[];
  job_id text;
  params text;
BEGIN
  IF base ~* '^https://([a-z]+\.)?linkedin\.com/jobs/' THEN
    job_id := coalesce(substring(query_string FROM '(?:^|&)currentJobId=([0-9]+)(?:&|$)'),
                       substring(base FROM '/jobs/view/(?:[^/]*-)?([0-9]+)/?$'));
    IF job_id IS NOT NULL THEN RETURN 'linkedin:' || job_id; END IF;
  END IF;
  parts := regexp_match(base, '^https://(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io/([^/]+)/jobs/([0-9]+)/?$');
  IF parts IS NOT NULL THEN RETURN 'greenhouse:' || parts[1] || ':' || parts[2]; END IF;
  parts := regexp_match(base, '^https://(jobs(?:\.eu)?\.lever\.co)/([^/]+)/([^/]+)(?:/apply)?/?$');
  IF parts IS NOT NULL THEN RETURN array_to_string(parts, ':'); END IF;
  parts := regexp_match(base, '^https://([^.]+)\.[^./]+\.myworkdayjobs\.com/.*/job/.*_([^/]+)/?$');
  IF parts IS NOT NULL THEN RETURN 'workday:' || array_to_string(parts, ':'); END IF;
  SELECT string_agg(p, '&' ORDER BY p) INTO params
    FROM unnest(string_to_array(query_string, '&')) p
    WHERE p <> '' AND p !~* '^(utm_[^=]+|trk|gh_src|gclid|fbclid|lever-source)=';
  RETURN rtrim(base, '/') || coalesce('?' || params, '');
END;
$$;

CREATE OR REPLACE FUNCTION public.save_posting(owner_id uuid, link text, company text, title text, platform text)
RETURNS public.saved_jobs LANGUAGE sql SET search_path = '' AS $$
  INSERT INTO public.saved_jobs(user_id, job_url, company_name, job_title, source, identity_key)
  VALUES(owner_id, link, company, title, platform, public.posting_key(link))
  ON CONFLICT (user_id, identity_key) DO UPDATE
    SET company_name = excluded.company_name, job_title = excluded.job_title
  RETURNING *;
$$;

--= openspec/changes/add-chrome-extension/specs/chrome-extension/spec.md#requirement-prior-applications
--# The system SHALL distinguish exact live application matches from possible matches and failed lookups.
CREATE OR REPLACE FUNCTION public.posting_history(owner_id uuid, link text, company text, title text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH saved AS (
    SELECT id, application_id FROM public.saved_jobs
    WHERE user_id = owner_id AND identity_key = public.posting_key(link)
  ), matches AS (
    SELECT a.id, a.id = (SELECT application_id FROM saved) OR
      public.posting_key(a.job_link) = public.posting_key(link) AS exact
    FROM public.applications a WHERE a.user_id = owner_id AND deleted_at IS NULL
      AND (a.id = (SELECT application_id FROM saved) OR public.posting_key(a.job_link) = public.posting_key(link)
        OR (lower(trim(a.company_name)) = lower(company) AND lower(trim(a.job_title)) = lower(title)))
  )
  SELECT jsonb_build_object('saved_id', (SELECT id FROM saved),
    'application_id', min(id) FILTER (WHERE exact),
    'possible_id', min(id) FILTER (WHERE exact IS NOT TRUE)) FROM matches;
$$;

--= openspec/changes/add-chrome-extension/specs/chrome-extension/spec.md#requirement-confirmed-application-tracking
--# The system SHALL record a confirmed external submission exactly once and never submit a form on an employer site.
CREATE OR REPLACE FUNCTION public.record_posting(owner_id uuid, bookmark uuid, submitted timestamptz)
RETURNS bigint LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  job public.saved_jobs;
  existing bigint;
BEGIN
  SELECT * INTO job FROM public.saved_jobs WHERE id = bookmark AND user_id = owner_id FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  existing := (public.posting_history(owner_id,job.job_url,job.company_name,job.job_title)->>'application_id')::bigint;
  IF existing IS NULL THEN
    INSERT INTO public.applications(user_id,job_title,company_name,company_link,job_link,status,date_applied)
      VALUES(owner_id,job.job_title,job.company_name,'',job.job_url,'applied',submitted)
      RETURNING id INTO existing;
  END IF;
  UPDATE public.saved_jobs SET application_id = existing WHERE user_id = owner_id AND id = bookmark;
  RETURN existing;
END;
$$;

CREATE OR REPLACE FUNCTION public.employer_filings(company text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH firms AS (
    SELECT lower(trim(employer_name)) AS employer, count(DISTINCT case_number) AS filings,
      min(received_date)::date AS first_date, max(received_date)::date AS last_date
    FROM public.h1b_applications WHERE visa_class = 'H-1B'
      AND public.cooldown_review_key(employer_name) = public.cooldown_review_key(company)
    GROUP BY 1
  )
  SELECT coalesce((SELECT to_jsonb(f) FROM firms f WHERE employer = lower(trim(company))),
    jsonb_build_object('state', CASE WHEN EXISTS(SELECT FROM firms) THEN 'review' ELSE 'none' END));
$$;

REVOKE ALL ON FUNCTION public.save_posting(uuid,text,text,text,text), public.posting_history(uuid,text,text,text),
  public.record_posting(uuid,uuid,timestamptz), public.employer_filings(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_posting(uuid,text,text,text,text), public.posting_history(uuid,text,text,text),
  public.record_posting(uuid,uuid,timestamptz), public.employer_filings(text) TO service_role;
