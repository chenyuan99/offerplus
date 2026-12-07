# Migration verification

Local validation against OfferPlus develop `0ce5bd2b7b40bd73f153980aa0933b3949dd4081` (December 7, 2026), with synthetic resume fixtures:

- Frontend Vitest: 49 passed, including 28 new workspace/version/semantic tests. The available local Vitest 4.1.12 differs from the lockfile's 5.1.2; CI installs the locked dependencies.
- Deno: 40 passed, 1 ignored (real Postgres/PostgREST integration needs Docker/PG).
- MCP: 9 passed under Node 26.
- Build: tsc and Vite bundle completed; sitemap generation passed via `node --import tsx src/utils/generateSitemap.ts` (the tsx CLI IPC listener is blocked locally). An explicit full-app typecheck shows existing unrelated diagnostics, not in newly added resume components.
- OpenSpec strict validation passed. Full Duvet report awaits CI because the pinned CLI is not installed locally and network access is restricted.
- No live AI provider, real resume text, or production database was used.

Pending: CI with locked dependencies including Duvet, Postgres/PostgREST RLS test, current-head SonarCloud gate, production deployment and smoke test, audit of excluded legacy research functionality, and verified history backup before repository retirement.
