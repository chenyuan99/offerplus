#!/usr/bin/env bash
# Runs the agent API against real Postgres + PostgREST in Docker:
# plain Postgres with a Supabase shim, the production applications table,
# then the real migrations under test.
#
#   supabase/functions/agent-api/integration/run.sh
set -euo pipefail
cd "$(dirname "$0")"

MIGRATIONS=../../../migrations
# Supabase walks filenames in byte order against a history sorted by version.
# A longer version sharing an 8-digit prefix sorts before the shorter file.
printf '%s\n' "$MIGRATIONS"/*.sql | LC_ALL=C sort | cut -d_ -f1 | LC_ALL=C sort -cu

NET=agent-api-it
PG=agent-api-it-pg
REST=agent-api-it-rest
PORT=${AGENT_API_IT_PORT:-54399}
# Throwaway credentials, fresh for each run.
PG_PASSWORD=$(openssl rand -hex 16)
AUTH_PASSWORD=$(openssl rand -hex 16)
SECRET=$(openssl rand -hex 32)

cleanup() {
  docker rm -f "$PG" "$REST" >/dev/null 2>&1 || true
  docker network rm "$NET" >/dev/null 2>&1 || true
}
trap cleanup EXIT
cleanup

docker network create "$NET" >/dev/null
docker run -d --name "$PG" --network "$NET" -e POSTGRES_PASSWORD="$PG_PASSWORD" postgres:16-alpine >/dev/null

# The image restarts the server once after init; wait for that to finish.
until docker logs "$PG" 2>&1 | grep -q 'PostgreSQL init process complete'; do sleep 0.5; done
until docker exec "$PG" pg_isready -U postgres -q; do sleep 0.5; done

psql() { docker exec -i "$PG" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
psql < supabase_shim.sql
psql -v auth_password="$AUTH_PASSWORD" <<< "ALTER ROLE authenticator PASSWORD :'auth_password';"
psql < base_schema.sql
# Replay pending migrations with the legacy schema and pre-existing policies.
psql < legacy_schema.sql
for pass in 1 2; do
  psql < "$MIGRATIONS/20240122000000_align_legacy_h1b_applications.sql"
  psql < "$MIGRATIONS/20240126_create_h1b_filter_functions.sql"
  psql < "$MIGRATIONS/20240127_optimize_h1b_performance.sql"
  psql < "$MIGRATIONS/20240621000000_profile_username_default.sql"
  psql < "$MIGRATIONS/20240622_remove_django_auth.sql"
  psql < "$MIGRATIONS/20250509_cleanup_legacy_tables.sql"
  psql < "$MIGRATIONS/20260522_backfill_company_names_and_create_api_keys.sql"
  psql < "$MIGRATIONS/20260523_fix_rls_policies.sql"
  psql < "$MIGRATIONS/20260718000000_create_documents_table.sql"
done
psql < "$MIGRATIONS/20261107_application_events_and_soft_delete.sql"

psql < "$MIGRATIONS/20261207000000_employer_cooldowns.sql"
psql < "$MIGRATIONS/20261207190000_resume_versions.sql"
for _ in 1 2; do
  psql < "$MIGRATIONS/20261228010000_rendercv_source.sql"
done
psql < resume_versions_rls.sql
for pass in 1 2; do
  psql < "$MIGRATIONS/20261213010000_chrome_extension.sql"
done
for pass in 1 2; do
  psql < "$MIGRATIONS/20261224040000_h1b_employer_summaries.sql"
  psql < "$MIGRATIONS/20261224070000_h1b_employer_matches.sql"
done
psql < chrome.sql
for pass in 1 2; do
  psql < "$MIGRATIONS/20261224010000_resume_opportunities.sql"
done
psql < resume_opportunities.sql
psql < "$MIGRATIONS/20261214010000_referral_manager.sql"
for pass in 1 2; do
  psql < "$MIGRATIONS/20261224050000_career_workflows.sql"
done
for pass in 1 2; do
  psql < "$MIGRATIONS/20261224060000_product_usage.sql"
done
psql < product_usage.sql
for pass in 1 2; do
  psql < "$MIGRATIONS/20261227000000_confirm_resume_submissions.sql"
done
psql < career.sql
for pass in 1 2; do
  psql < "$MIGRATIONS/20261229010000_reviewed_panel_transfer.sql"
  psql < "$MIGRATIONS/20261229020000_panel_workspace.sql"
done
psql < panel.sql
psql < legacy_replay.sql
for pass in 1 2; do
  psql < "$MIGRATIONS/20261225010000_store_account_deletion.sql"
done
psql < account_deletion.sql
for pass in 1 2; do
  psql < "$MIGRATIONS/20261227010000_application_archive.sql"
done
psql < application_archive.sql
for pass in 1 2; do
  psql < "$MIGRATIONS/20261229030000_local_mcp.sql"
done
psql < local_mcp.sql

# Exercise the H1B status-option functions in a separate disposable database.
psql -c "CREATE DATABASE h1b_status_test;"
for migration in 20240122000000_align_legacy_h1b_applications.sql 20240123_create_h1b_applications_table.sql \
  20240126_create_h1b_filter_functions.sql 20240127_optimize_h1b_performance.sql; do
  psql -d h1b_status_test < "$MIGRATIONS/$migration"
done
psql -d h1b_status_test -1 -f - < "$MIGRATIONS/20261224030000_h1b_explorer_disclosures.sql"
psql -d h1b_status_test < ../../../tests/h1b-status-options.sql
psql -d h1b_status_test < ../../../scripts/h1b/create-h1b-unique-value-functions.sql
psql -d h1b_status_test < ../../../tests/h1b-status-options.sql

docker run -d --name "$REST" --network "$NET" -p "$PORT:3000" \
  -e PGRST_DB_URI="postgres://authenticator:$AUTH_PASSWORD@$PG:5432/postgres" \
  -e PGRST_DB_SCHEMAS=public \
  -e PGRST_DB_ANON_ROLE=anon \
  -e PGRST_JWT_SECRET="$SECRET" \
  postgrest/postgrest:v12.2.3 >/dev/null
until curl -sf "http://localhost:$PORT/" >/dev/null; do sleep 0.5; done

AGENT_API_IT_URL="http://localhost:$PORT" AGENT_API_IT_JWT_SECRET="$SECRET" \
  deno test --allow-net=localhost --allow-env integration.test.ts

# Check the server's channel header through the real PostgREST role and upsert.
psql <<'SQL'
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM product_metrics.report() WHERE feature='swelist' AND action='new' AND total=1)
    OR NOT EXISTS (SELECT FROM product_metrics.report() WHERE feature='swelist' AND action='repeat' AND total=1) THEN
    RAISE EXCEPTION 'Expected one swelist bookmark and one repeat';
  END IF;
END $$;
SQL
