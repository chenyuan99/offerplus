-- The early H-1B migrations were already recorded on the legacy project.
CREATE TABLE public.h1b_applications (
  id bigserial PRIMARY KEY, job_id text, employer_name text, job_title text,
  job_location text, wage_offered text, wage_unit text, wage_source text,
  approved_date date, status text, created_at timestamptz, updated_at timestamptz
);
ALTER TABLE public.h1b_applications ENABLE ROW LEVEL SECURITY;
INSERT INTO public.h1b_applications(job_id) VALUES ('legacy-job');
CREATE TABLE public.tracks_company (id integer PRIMARY KEY);
CREATE TABLE public.tracks_job (company_id integer REFERENCES public.tracks_company);
INSERT INTO public.tracks_company VALUES (1);
INSERT INTO public.tracks_job VALUES (1);
CREATE TABLE public.jobgpt_jobposting (active boolean, is_visible boolean);
CREATE TABLE public.resumes (user_id uuid);
ALTER TABLE public.profiles ADD COLUMN email text, ADD COLUMN created_at timestamptz, ADD COLUMN updated_at timestamptz;
ALTER TABLE public.profiles ADD COLUMN username text;
UPDATE public.profiles SET username='existing' WHERE id='11111111-1111-1111-1111-111111111111';
ALTER TABLE public.profiles ADD UNIQUE NULLS NOT DISTINCT (username);
ALTER TABLE auth.users ADD COLUMN created_at timestamptz, ADD COLUMN updated_at timestamptz;

-- Minimal Storage shim for the document migration.
CREATE SCHEMA storage;
CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean);
CREATE TABLE storage.objects (bucket_id text, name text, owner_id text);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION storage.foldername(text) RETURNS text[] LANGUAGE sql AS $$ SELECT string_to_array($1,'/') $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT current_user::text $$;
GRANT USAGE ON SCHEMA storage TO authenticated, anon;
GRANT SELECT ON storage.objects TO authenticated, anon;
