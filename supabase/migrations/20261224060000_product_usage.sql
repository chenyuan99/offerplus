--= openspec/changes/measure-product-usage/specs/product-usage/spec.md#requirement-private-counters
--# OfferPlus SHALL aggregate fixed actions by authenticated account and UTC day in private Supabase storage and restrict usage reports to operators.
CREATE SCHEMA IF NOT EXISTS product_metrics;
REVOKE ALL ON SCHEMA product_metrics FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS product_metrics.daily (
  day date NOT NULL,
  action text NOT NULL,
  account uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  hits bigint NOT NULL DEFAULT 1,
  PRIMARY KEY (day, action, account)
);
ALTER TABLE product_metrics.daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON product_metrics.daily FROM PUBLIC, anon, authenticated, service_role;
CREATE INDEX IF NOT EXISTS usage_account_idx ON product_metrics.daily(account);

CREATE OR REPLACE FUNCTION product_metrics.increment(actor uuid, event_name text)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE today date := timezone('UTC', now())::date;
BEGIN
  DELETE FROM product_metrics.daily WHERE day < today - 89;
  INSERT INTO product_metrics.daily AS d(day, action, account) VALUES(today, event_name, actor)
    ON CONFLICT (day, action, account) DO UPDATE SET hits = d.hits + 1;
END;
$$;

-- No payload, client-supplied account, date or quantity. Server actions are separate.
CREATE OR REPLACE FUNCTION public.record_product_usage(p_action text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE actor uuid := auth.uid();
BEGIN
  IF actor IS NULL OR p_action IS NULL OR p_action NOT IN (
    'dashboard.open', 'profile.open', 'companies.open', 'companies.detail',
    'resumegpt.open', 'jobgpt.open', 'saved_jobs.open', 'referrals.open',
    'interview.open', 'h1b.open', 'applications.form', 'applications.edit',
    'internships.open', 'saved_jobs.save', 'saved_jobs.resume', 'resumegpt.analyze',
    'resumegpt.guidance', 'resumegpt.export', 'jobgpt.generate', 'interview.complete',
    'h1b.detail', 'profile.resume'
  ) THEN
    RAISE EXCEPTION 'Invalid product action' USING ERRCODE = '22023';
  END IF;
  PERFORM product_metrics.increment(actor, p_action);
END;
$$;
REVOKE ALL ON FUNCTION public.record_product_usage(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_product_usage(text) TO authenticated;

--= openspec/changes/measure-product-usage/specs/product-usage/spec.md#requirement-bookmark-attribution
--# OfferPlus SHALL distinguish new swelist bookmarks from repeated saves on the server without collecting CLI searches.
-- On conflict the row keeps its FIRST source. Only trust channel headers from the service.
CREATE OR REPLACE FUNCTION product_metrics.bookmark_action(operation text)
RETURNS text LANGUAGE plpgsql STABLE SET search_path = '' AS $$
DECLARE channel text;
BEGIN
  IF current_setting('role') = 'service_role' THEN
    channel := nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-offerplus-source';
  END IF;
  RETURN CASE channel
    WHEN 'swelist' THEN 'swelist'
    WHEN 'chrome-extension' THEN 'extension'
    WHEN 'agent-api' THEN 'agent'
    ELSE 'saved_jobs'
  END || CASE operation WHEN 'INSERT' THEN '.new' ELSE '.repeat' END;
END;
$$;

CREATE OR REPLACE FUNCTION product_metrics.capture()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE event_name text := TG_ARGV[0];
BEGIN
  IF TG_TABLE_NAME = 'saved_jobs' THEN
    event_name := product_metrics.bookmark_action(TG_OP);
  END IF;
  IF NEW.user_id IS NOT NULL THEN
    PERFORM product_metrics.increment(NEW.user_id, event_name);
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Keep the underlying operation available. Never log row values or request data.
  RAISE WARNING 'Usage counter unavailable (%)', SQLSTATE;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER usage_bookmark AFTER INSERT OR UPDATE OF company_name, job_title ON public.saved_jobs
  FOR EACH ROW EXECUTE FUNCTION product_metrics.capture();
CREATE OR REPLACE TRIGGER usage_applications_create AFTER INSERT ON public.applications
  FOR EACH ROW EXECUTE FUNCTION product_metrics.capture('applications.create');
CREATE OR REPLACE TRIGGER usage_applications_status AFTER UPDATE OF status ON public.applications
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION product_metrics.capture('applications.status');
CREATE OR REPLACE TRIGGER usage_cooldowns_create AFTER INSERT ON public.employer_cooldowns
  FOR EACH ROW EXECUTE FUNCTION product_metrics.capture('cooldowns.create');
CREATE OR REPLACE TRIGGER usage_resumegpt_version AFTER INSERT ON public.resume_versions
  FOR EACH ROW EXECUTE FUNCTION product_metrics.capture('resumegpt.version');
CREATE OR REPLACE TRIGGER usage_resumegpt_submission AFTER INSERT ON public.resume_events
  FOR EACH ROW EXECUTE FUNCTION product_metrics.capture('resumegpt.submission');
CREATE OR REPLACE TRIGGER usage_resumegpt_library AFTER INSERT OR UPDATE ON public.career_libraries
  FOR EACH ROW EXECUTE FUNCTION product_metrics.capture('resumegpt.library');
CREATE OR REPLACE TRIGGER usage_referrals_contact AFTER INSERT ON public.referral_contacts
  FOR EACH ROW EXECUTE FUNCTION product_metrics.capture('referrals.contact');
CREATE OR REPLACE TRIGGER usage_referrals_request AFTER INSERT ON public.referral_requests
  FOR EACH ROW EXECUTE FUNCTION product_metrics.capture('referrals.request');
CREATE OR REPLACE TRIGGER usage_referrals_stage AFTER UPDATE OF stage ON public.referral_requests
  FOR EACH ROW WHEN (OLD.stage IS DISTINCT FROM NEW.stage)
  EXECUTE FUNCTION product_metrics.capture('referrals.stage');
CREATE OR REPLACE TRIGGER usage_profile_document AFTER INSERT ON public.documents
  FOR EACH ROW EXECUTE FUNCTION product_metrics.capture('profile.document');
CREATE OR REPLACE TRIGGER usage_agent_key AFTER INSERT ON public.api_keys
  FOR EACH ROW EXECUTE FUNCTION product_metrics.capture('agent.key');
CREATE OR REPLACE TRIGGER usage_agent_key_use AFTER UPDATE OF last_used_at ON public.api_keys
  FOR EACH ROW WHEN (NEW.last_used_at IS NOT NULL AND OLD.last_used_at IS DISTINCT FROM NEW.last_used_at)
  EXECUTE FUNCTION product_metrics.capture('agent.key_use');
CREATE OR REPLACE TRIGGER usage_extension_connect AFTER UPDATE OF token_hash ON public.extension_grants
  FOR EACH ROW WHEN (OLD.token_hash IS NULL AND NEW.token_hash IS NOT NULL)
  EXECUTE FUNCTION product_metrics.capture('extension.connect');

-- Inclusive UTC window. Count each account once per action across the entire window.
CREATE OR REPLACE FUNCTION product_metrics.report(days integer DEFAULT 30)
RETURNS TABLE(feature text, action text, total bigint, accounts bigint)
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT split_part(d.action, '.', 1), split_part(d.action, '.', 2),
         sum(d.hits)::bigint, count(DISTINCT d.account)
    FROM product_metrics.daily d
    WHERE d.day >= timezone('UTC', now())::date - (least(90, greatest(1, days)) - 1)
    GROUP BY d.action ORDER BY d.action;
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA product_metrics FROM PUBLIC, anon, authenticated, service_role;
