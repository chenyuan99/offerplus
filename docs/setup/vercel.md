# Vercel frontend configuration

Use `frontend/` as the project root. In **Settings → Environment Variables**, select the deployment environments that should receive each value. Use a development Supabase project for previews.

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public client key for that project |
| `NEXT_PUBLIC_SITE_URL` | Canonical public website URL |
| `NEXT_PUBLIC_LOGO_DEV_TOKEN` | Optional public Logo.dev token |

Vite exposes `NEXT_PUBLIC_` variables to browsers. Keep service role credentials and AI provider keys in server-side secrets. See [frontend configuration](../../frontend/.env.example).

Redeploy after changes so Vite picks up the new values. Check sign-in and the Supabase redirect allowlist for each deployed domain.
