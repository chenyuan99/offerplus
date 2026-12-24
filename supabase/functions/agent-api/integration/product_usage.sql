BEGIN;
--= openspec/changes/measure-product-usage/specs/product-usage/spec.md#requirement-private-counters
--# OfferPlus SHALL aggregate fixed actions by authenticated account and UTC day in private Supabase storage and restrict usage reports to operators.
DO $$
DECLARE
  web_role CONSTANT name := 'authenticated';
  claim_key CONSTANT text := 'request.jwt.claim.sub';
  alice CONSTANT text := '11111111-1111-1111-1111-111111111111';
  opened CONSTANT text := 'saved_jobs.open';
  invalid text;
BEGIN
  INSERT INTO product_metrics.daily VALUES (timezone('UTC', now())::date - 90, opened, alice::uuid, 7);
  IF has_function_privilege('anon','public.record_product_usage(text)','execute')
    OR has_schema_privilege(web_role,'product_metrics','usage')
    OR has_schema_privilege('anon','product_metrics','usage')
    OR has_function_privilege(web_role,'product_metrics.report(integer)','execute')
    OR has_table_privilege(web_role,'product_metrics.daily','select,insert,update,delete') THEN
    RAISE EXCEPTION 'Unexpected app access to telemetry';
  END IF;
  SET LOCAL ROLE authenticated;
  PERFORM set_config(claim_key, alice, true);
  PERFORM public.record_product_usage(opened);
  PERFORM public.record_product_usage(opened);
  FOREACH invalid IN ARRAY ARRAY[NULL,'swelist.new','free form','saved_jobs.open?secret'] LOOP
    BEGIN
      PERFORM public.record_product_usage(invalid);
      RAISE EXCEPTION 'Accepted invalid telemetry';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
  END LOOP;
  PERFORM set_config(claim_key, '22222222-2222-2222-2222-222222222222', true);
  PERFORM public.record_product_usage(opened);
  RESET ROLE;
  IF NOT EXISTS (SELECT FROM product_metrics.report() WHERE feature='saved_jobs' AND action='open' AND total=3 AND accounts=2)
    OR (SELECT count(*) FROM product_metrics.daily WHERE action=opened) <> 2 THEN
    RAISE EXCEPTION 'Incorrect daily aggregation, expiry or account attribution';
  END IF;
END $$;

--= openspec/changes/measure-product-usage/specs/product-usage/spec.md#requirement-bookmark-attribution
--# OfferPlus SHALL distinguish new swelist bookmarks from repeated saves on the server without collecting CLI searches.
DO $$
DECLARE
  owner_id CONSTANT uuid := '11111111-1111-1111-1111-111111111111';
  employer CONSTANT text := 'Example';
  position_title CONSTANT text := 'Developer';
  cli CONSTANT text := 'swelist';
  web_link CONSTANT text := 'https://example.test/web';
  cli_link CONSTANT text := 'https://example.test/cli';
BEGIN
  SET LOCAL request.headers = '{"x-offerplus-source":"swelist"}';
  SET LOCAL ROLE authenticated;
  PERFORM public.tailor_listing(auth.uid(),web_link,employer,position_title,'');
  RESET ROLE;
  SET LOCAL ROLE service_role;
  PERFORM public.save_posting(owner_id,cli_link,employer,position_title,cli);
  PERFORM public.save_posting(owner_id,cli_link || '?utm_campaign=retry',employer,position_title,cli);
  PERFORM public.save_posting('22222222-2222-2222-2222-222222222222',web_link,employer,position_title,cli);
  UPDATE public.saved_jobs SET application_id=NULL WHERE user_id=owner_id;
  SET LOCAL request.headers = '{"x-offerplus-source":"chrome-extension"}';
  PERFORM public.save_posting(owner_id,cli_link,employer,position_title,'Other');
  RESET ROLE;
  IF NOT EXISTS (SELECT FROM product_metrics.report() WHERE feature=cli AND action='new' AND total=1)
    OR NOT EXISTS (SELECT FROM product_metrics.report() WHERE feature=cli AND action='repeat' AND total=2 AND accounts=2)
    OR NOT EXISTS (SELECT FROM product_metrics.report() WHERE feature='extension' AND action='repeat' AND total=1)
    OR NOT EXISTS (SELECT FROM product_metrics.report() WHERE feature='saved_jobs' AND action='new' AND total=1)
    OR EXISTS (SELECT FROM public.saved_jobs WHERE job_url=web_link AND source=cli) THEN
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
