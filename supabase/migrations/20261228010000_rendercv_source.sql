--= openspec/changes/support-rendercv-yaml/specs/rendercv-workspace/spec.md#requirement-version-fidelity
--# ResumeGPT SHALL save owner-scoped YAML snapshots with readable matching text and restore and download the selected source without altering plain versions or submitted files.
-- Inherit owner RLS and existing insert/select grants. Only archived_at is updatable.
ALTER TABLE public.resume_versions
  ADD COLUMN IF NOT EXISTS rendercv_yaml text
  CHECK (octet_length(rendercv_yaml) BETWEEN 1 AND 65536);
