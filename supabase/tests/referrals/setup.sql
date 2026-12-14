-- Only run in an empty, disposable PostgreSQL database. The harness rolls back.
BEGIN;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
GRANT USAGE ON SCHEMA auth TO authenticated, anon;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
INSERT INTO auth.users SELECT gen_random_uuid() FROM generate_series(1, 2);
CREATE TABLE public.applications (
    id serial PRIMARY KEY,
    user_id uuid REFERENCES auth.users ON DELETE CASCADE
);
INSERT INTO public.applications(user_id) SELECT id FROM auth.users;
SELECT set_config('test.a', (SELECT user_id::text FROM applications WHERE id = 1), true);
SELECT set_config('test.b', (SELECT user_id::text FROM applications WHERE id = 2), true);

ALTER TABLE public.applications ENABLE ROW LEVEL SECURITY;
GRANT SELECT, DELETE ON public.applications TO authenticated;
CREATE POLICY own_applications ON public.applications TO authenticated USING (user_id = auth.uid());
-- Model hosted defaults, including the server role that bypasses RLS.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;

-- Test-only helpers for switching the simulated JWT and retaining A's known ID.
CREATE FUNCTION auth.test_actor(actor text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claim.sub', coalesce(current_setting('test.' || actor, true), ''), true)
$$;
CREATE FUNCTION auth.test_contact() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT current_setting('test.contact')::uuid
$$;
