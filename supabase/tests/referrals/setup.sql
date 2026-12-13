-- Only run in an empty, disposable PostgreSQL database. The harness rolls back.
BEGIN;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
GRANT USAGE ON SCHEMA auth TO authenticated, anon;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
INSERT INTO auth.users SELECT gen_random_uuid() FROM generate_series(1, 2);
CREATE TABLE public.applications (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES auth.users
);
INSERT INTO public.applications(user_id) SELECT id FROM auth.users;
SELECT set_config('test.a', (SELECT user_id::text FROM applications WHERE id = 1), true);
SELECT set_config('test.b', (SELECT user_id::text FROM applications WHERE id = 2), true);
