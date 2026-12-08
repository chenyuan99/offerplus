-- applications as it exists in production, which predates the migrations
-- folder. Columns follow frontend/src/types/supabase.ts; policies follow
-- 20260523_fix_rls_policies.sql.

CREATE TABLE public.applications (
  id           serial PRIMARY KEY,
  user_id      uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  job_title    text,
  company_name text,
  job_link     text,
  company_link text,
  status       text,
  date_applied timestamptz,
  notes        text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.applications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own applications"
  ON public.applications FOR SELECT TO authenticated
  USING (auth.uid() = user_id);
CREATE POLICY "Users can create their own applications"
  ON public.applications FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update their own applications"
  ON public.applications FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete their own applications"
  ON public.applications FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

INSERT INTO auth.users (id, email) VALUES
  ('11111111-1111-1111-1111-111111111111', 'alice@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.com');

-- Minimal pre-existing profile table shape needed by resume analysis.
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  resume_text text
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view their own profiles"
  ON public.profiles FOR SELECT TO authenticated USING (auth.uid() = id);

INSERT INTO public.profiles(id, resume_text) VALUES
  ('11111111-1111-1111-1111-111111111111', 'Java Scala'),
  ('22222222-2222-2222-2222-222222222222', 'Python React');
