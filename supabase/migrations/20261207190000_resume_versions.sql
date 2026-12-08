--= openspec/changes/integrate-resumegpt/specs/resume-analysis/spec.md#requirement-user-owned-resume-versions
--# The system SHALL let authenticated users create and select named resume text versions and associate a version and similarity result with their own application without exposing another user's data.

CREATE TABLE IF NOT EXISTS public.resume_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  resume_text text NOT NULL CHECK (
    char_length(resume_text) BETWEEN 1 AND 20000 AND btrim(resume_text) <> ''
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, user_id)
);

CREATE INDEX IF NOT EXISTS resume_versions_user_created_idx
  ON public.resume_versions (user_id, created_at DESC);

-- Composite keys ensure associations cannot refer to a different owner's rows,
-- even if a client supplies an arbitrary application or version identifier.
CREATE UNIQUE INDEX IF NOT EXISTS applications_id_user_id_resume_idx
  ON public.applications (id, user_id);

CREATE TABLE IF NOT EXISTS public.application_resume_versions (
  application_id bigint PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  resume_version_id uuid NOT NULL,
  similarity_score numeric(5, 2) CHECK (similarity_score BETWEEN 0 AND 100),
  keyword_coverage numeric(5, 2) CHECK (keyword_coverage BETWEEN 0 AND 100),
  linked_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((similarity_score IS NULL) = (keyword_coverage IS NULL)),
  FOREIGN KEY (application_id, user_id)
    REFERENCES public.applications (id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (resume_version_id, user_id)
    REFERENCES public.resume_versions (id, user_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS application_resume_versions_user_idx
  ON public.application_resume_versions (user_id);
CREATE INDEX IF NOT EXISTS application_resume_versions_version_idx
  ON public.application_resume_versions (resume_version_id, user_id);

ALTER TABLE public.resume_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.application_resume_versions ENABLE ROW LEVEL SECURITY;

-- Saved snapshots are immutable; edited text becomes a new version.
REVOKE ALL ON public.resume_versions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.resume_versions TO authenticated;
REVOKE ALL ON public.application_resume_versions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.application_resume_versions TO authenticated;

DROP POLICY IF EXISTS resume_versions_owner ON public.resume_versions;
CREATE POLICY resume_versions_owner ON public.resume_versions
  FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS application_resume_versions_owner ON public.application_resume_versions;
CREATE POLICY application_resume_versions_owner ON public.application_resume_versions
  FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.applications a
      WHERE a.id = application_id AND a.user_id = (SELECT auth.uid())
    )
    AND EXISTS (
      SELECT 1 FROM public.resume_versions r
      WHERE r.id = resume_version_id AND r.user_id = (SELECT auth.uid())
    )
  );
