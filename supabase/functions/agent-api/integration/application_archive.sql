BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL TIME ZONE 'America/Los_Angeles';
SET LOCAL request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

--= openspec/changes/archive-unanswered-applications/specs/application-archive/spec.md#requirement-unanswered-applications
--# The tracker SHALL archive only live, unrestored Applied roles past three calendar months in UTC without prior progress or a recorded outcome.
DO $$
DECLARE
  app public.applications;
  owner_id uuid := auth.uid();
BEGIN
  IF public.application_archive_due('2026-01-15T00:00Z','2026-04-15')
    OR NOT public.application_archive_due('2026-01-15T23:59Z','2026-04-16')
    OR public.application_archive_due('2023-11-30T00:00Z','2024-02-29')
    OR NOT public.application_archive_due('2023-11-30T00:00Z','2024-03-01')
    OR public.application_archive_due('2026-05-31T00:00Z','2026-08-31')
    OR public.application_archive_due(NULL,current_date) THEN
    RAISE EXCEPTION 'Wrong three-month boundary';
  END IF;

  INSERT INTO public.applications(user_id,status,date_applied) VALUES
    (owner_id,'applied','2000-01-01') RETURNING * INTO app;
  INSERT INTO public.resume_events(user_id,application_id,method,employer,role,description,version_name,resume_text)
    VALUES(owner_id,app.id,'Receipt','Example','Engineer','','Base','SQL');
  UPDATE public.applications SET notes='Edited today',updated_at=now() WHERE id=app.id RETURNING * INTO app;
  IF NOT public.is_archived(app) THEN RAISE EXCEPTION 'Receipt or edit prevented archive'; END IF;
  UPDATE public.resume_events SET outcome='Interview' WHERE application_id=app.id;
  IF public.is_archived(app) THEN RAISE EXCEPTION 'Archived confirmed outcome'; END IF;
  UPDATE public.resume_events SET outcome=NULL WHERE application_id=app.id;
  UPDATE public.applications SET status='oa' WHERE id=app.id RETURNING * INTO app;
  IF public.is_archived(app) THEN RAISE EXCEPTION 'Archived assessment'; END IF;
  UPDATE public.applications SET status='applied' WHERE id=app.id RETURNING * INTO app;
  IF public.is_archived(app) THEN RAISE EXCEPTION 'Ignored assessment history'; END IF;
END $$;
ROLLBACK;
