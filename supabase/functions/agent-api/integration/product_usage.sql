BEGIN;
--= openspec/changes/measure-product-usage/specs/product-usage/spec.md#requirement-private-counters
--# OfferPlus SHALL aggregate fixed actions by authenticated account and UTC day in private Supabase storage and restrict usage reports to operators.
INSERT INTO product_metrics.daily VALUES
  (timezone('UTC', now())::date - 90, 'saved_jobs.open', '11111111-1111-1111-1111-111111111111', 7);
DO $$
BEGIN
  IF has_function_privilege('anon','public.record_product_usage(text)','execute')
    OR has_schema_privilege('authenticated','product_metrics','usage')
    OR has_schema_privilege('anon','product_metrics','usage')
    OR has_function_privilege('authenticated','product_metrics.report(integer)','execute')
    OR has_table_privilege('authenticated','product_metrics.daily','select,insert,update,delete') THEN
    RAISE EXCEPTION 'Unexpected app access to telemetry';
  END IF;
END $$;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
SELECT public.record_product_usage('saved_jobs.open');
SELECT public.record_product_usage('saved_jobs.open');
DO $$
DECLARE invalid text;
BEGIN
  FOREACH invalid IN ARRAY ARRAY[NULL,'swelist.new','free form','saved_jobs.open?secret'] LOOP
    BEGIN
      PERFORM public.record_product_usage(invalid);
      RAISE EXCEPTION 'Accepted invalid telemetry';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
  END LOOP;
END $$;
SET LOCAL request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
SELECT public.record_product_usage('saved_jobs.open');
RESET ROLE;
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM product_metrics.report() WHERE feature='saved_jobs' AND action='open' AND total=3 AND accounts=2)
    OR (SELECT count(*) FROM product_metrics.daily WHERE action='saved_jobs.open') <> 2 THEN
    RAISE EXCEPTION 'Incorrect daily aggregation, expiry or account attribution';
  END IF;
END $$;

--= openspec/changes/measure-product-usage/specs/product-usage/spec.md#requirement-bookmark-attribution
--# OfferPlus SHALL distinguish new swelist bookmarks from repeated saves on the server without collecting CLI searches.
SET LOCAL request.headers = '{"x-offerplus-source":"swelist"}';
SET LOCAL ROLE authenticated;
SELECT public.tailor_listing(auth.uid(),'https://example.test/web','Example','Developer','');
RESET ROLE;
SET LOCAL ROLE service_role;
DO $$
DECLARE owner_id uuid := '11111111-1111-1111-1111-111111111111';
BEGIN
  PERFORM public.save_posting(owner_id,'https://example.test/cli','Example','Developer','swelist');
  PERFORM public.save_posting(owner_id,'https://example.test/cli?utm_campaign=retry','Example','Developer','swelist');
  PERFORM public.save_posting('22222222-2222-2222-2222-222222222222','https://example.test/web','Example','Developer','swelist');
  UPDATE public.saved_jobs SET application_id=NULL WHERE user_id=owner_id;
END $$;
SET LOCAL request.headers = '{"x-offerplus-source":"chrome-extension"}';
SELECT public.save_posting('11111111-1111-1111-1111-111111111111','https://example.test/cli','Example','Developer','Other');
RESET ROLE;
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM product_metrics.report() WHERE feature='swelist' AND action='new' AND total=1)
    OR NOT EXISTS (SELECT FROM product_metrics.report() WHERE feature='swelist' AND action='repeat' AND total=2 AND accounts=2)
    OR NOT EXISTS (SELECT FROM product_metrics.report() WHERE feature='extension' AND action='repeat' AND total=1)
    OR NOT EXISTS (SELECT FROM product_metrics.report() WHERE feature='saved_jobs' AND action='new' AND total=1)
    OR EXISTS (SELECT FROM public.saved_jobs WHERE job_url='https://example.test/web' AND source='swelist') THEN
    RAISE EXCEPTION 'Incorrect source or duplicate attribution';
  END IF;
END $$;

SET LOCAL request.headers = '{}';
DO $$
DECLARE actor uuid := gen_random_uuid(); app bigint;
BEGIN
  INSERT INTO auth.users(id) VALUES(actor);
  INSERT INTO public.applications(user_id,status) VALUES(actor,'applied') RETURNING id INTO app;
  UPDATE public.applications SET status='applied' WHERE id=app;
  UPDATE public.applications SET status='interview' WHERE id=app;
  IF NOT EXISTS (SELECT FROM product_metrics.daily WHERE account=actor AND action='applications.create' AND hits=1)
    OR NOT EXISTS (SELECT FROM product_metrics.daily WHERE account=actor AND action='applications.status' AND hits=1) THEN
    RAISE EXCEPTION 'Application changes were not counted exactly once';
  END IF;
  DELETE FROM public.applications WHERE id=app;
  DELETE FROM auth.users WHERE id=actor;
  IF EXISTS (SELECT FROM product_metrics.daily WHERE account=actor) THEN RAISE EXCEPTION 'Usage survived account deletion'; END IF;
END $$;
ROLLBACK;
