-- A legacy UNIQUE NULLS NOT DISTINCT constraint permits only one unnamed
-- profile. Both the signup trigger and Profile's resume upsert omit username.
-- Preserve assigned names, existing defaults and ordinary nullable schemas.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_index i
    JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0]
    WHERE i.indrelid = 'public.profiles'::regclass
      AND i.indisunique AND i.indnullsnotdistinct AND i.indnkeyatts = 1
      AND a.attname = 'username' AND NOT a.atthasdef
  ) THEN
    ALTER TABLE public.profiles ALTER COLUMN username
      SET DEFAULT ('user_' || replace(gen_random_uuid()::text, '-', ''));
  END IF;
END $$;
