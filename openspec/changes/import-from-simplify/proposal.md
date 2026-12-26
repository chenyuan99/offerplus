# Proposal

## Why
Issue #52 requests importing Simplify application history. The repository has an outdated Django guide and lacks a dashboard import.

## What Changes
- Add local CSV selection, validated preview and explicit import to the dashboard.
- Preserve supported application fields and reject invalid rows before writing.
- Skip existing and file-local duplicates without updating records.
- Use authenticated Supabase writes and document the supported export contract.

## Capabilities
### New Capabilities
- `application-import`: Validated, user-scoped CSV application imports.
### Modified Capabilities
None.

## Impact
Frontend dashboard, CSV utility, import service, component, tests and import guide. No database migration or external Simplify API. Existing unrelated work is excluded.
