--= openspec/changes/connect-resume-opportunities/specs/resume-opportunities/spec.md#requirement-opportunity-context
--# Each application and saved job SHALL open an owner-scoped ResumeGPT workspace with an explicitly saved job description.
CREATE UNIQUE INDEX IF NOT EXISTS saved_jobs_id_owner_idx ON public.saved_jobs(id, user_id);

-- Keep bookmark writes separate from the extension's read-only web grants.
CREATE TABLE IF NOT EXISTS public.resume_opportunities (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  application_id bigint UNIQUE,
  saved_job_id uuid UNIQUE,
  description text NOT NULL CHECK (char_length(description) <= 20000),
  draft_version_id uuid,
  CHECK (num_nonnulls(application_id, saved_job_id) = 1),
  FOREIGN KEY (application_id, user_id) REFERENCES public.applications(id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (saved_job_id, user_id) REFERENCES public.saved_jobs(id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (draft_version_id, user_id) REFERENCES public.resume_versions(id, user_id)
    ON DELETE SET NULL (draft_version_id)
);

--= openspec/changes/connect-resume-opportunities/specs/resume-opportunities/spec.md#requirement-confirmed-submission
--# The dashboard SHALL show the confirmed resume text for an application independently of draft links.
-- Independent of the mutable analysis link. A version in use must be
-- unconfirmed or replaced explicitly before it can be deleted.
CREATE TABLE IF NOT EXISTS public.resume_confirmations (
  application_id bigint PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  resume_version_id uuid NOT NULL,
  FOREIGN KEY (application_id, user_id) REFERENCES public.applications(id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (resume_version_id, user_id) REFERENCES public.resume_versions(id, user_id)
);
CREATE INDEX IF NOT EXISTS resume_confirmations_version_idx ON public.resume_confirmations(resume_version_id);
CREATE INDEX IF NOT EXISTS resume_opportunities_version_idx ON public.resume_opportunities(draft_version_id);

ALTER TABLE public.resume_opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resume_confirmations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.resume_opportunities, public.resume_confirmations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.resume_opportunities, public.resume_confirmations TO authenticated;

DROP POLICY IF EXISTS own_opportunity ON public.resume_opportunities;
CREATE POLICY own_opportunity ON public.resume_opportunities FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()) AND (
    EXISTS (SELECT 1 FROM public.applications a WHERE a.id = application_id AND a.user_id = (SELECT auth.uid()) AND a.deleted_at IS NULL)
    OR EXISTS (SELECT 1 FROM public.saved_jobs j WHERE j.id = saved_job_id AND j.user_id = (SELECT auth.uid()))
  ));

DROP POLICY IF EXISTS own_confirmation ON public.resume_confirmations;
CREATE POLICY own_confirmation ON public.resume_confirmations FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()) AND
    EXISTS (SELECT 1 FROM public.applications a WHERE a.id = application_id AND a.user_id = (SELECT auth.uid()) AND a.deleted_at IS NULL)
  );
