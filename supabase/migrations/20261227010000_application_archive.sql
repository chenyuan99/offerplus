-- Restoration is an explicit preference for this application, independent of
-- changes to notes, timestamps and the soft-delete lifecycle.
ALTER TABLE public.applications
  ADD COLUMN IF NOT EXISTS archive_exempt boolean NOT NULL DEFAULT false;

-- Add months to the submission date so month ends clamp in the target month.
CREATE OR REPLACE FUNCTION public.application_archive_due(applied timestamptz, today date)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT applied IS NOT NULL
    AND ((applied AT TIME ZONE 'UTC')::date + interval '3 months')::date < today
$$;

--= openspec/changes/archive-unanswered-applications/specs/application-archive/spec.md#requirement-unanswered-applications
--# The tracker SHALL archive only live, unrestored Applied roles past three calendar months in UTC without prior progress or a recorded outcome.
-- PostgREST computed field. Evaluate under the caller's RLS policies before
-- pagination. A late response immediately moves the row out of the archive.
CREATE OR REPLACE FUNCTION public.is_archived(public.applications)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER AS $$
  SELECT CASE WHEN $1.status = 'applied' AND $1.deleted_at IS NULL AND NOT $1.archive_exempt
    AND public.application_archive_due($1.date_applied, (now() AT TIME ZONE 'UTC')::date)
  THEN NOT EXISTS (
    SELECT FROM public.application_events e
    WHERE e.user_id = $1.user_id AND e.application_id = $1.id
      AND (e.before->>'status' <> $1.status::text OR e.after->>'status' <> $1.status::text)
  ) AND NOT EXISTS (
    SELECT FROM public.resume_events r
    WHERE r.user_id = $1.user_id AND r.application_id = $1.id
      AND nullif(trim(r.outcome), '') IS NOT NULL
  ) ELSE false END
$$;

REVOKE ALL ON FUNCTION public.is_archived(public.applications),
  public.application_archive_due(timestamptz, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_archived(public.applications),
  public.application_archive_due(timestamptz, date) TO authenticated, service_role;
