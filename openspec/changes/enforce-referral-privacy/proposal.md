## Why

Referral contacts must stay private before the first public push. A clean final diff cannot detect deleted content still in history.

## What Changes

- Add local publication and offline release checks and exercise them in disposable Git repositories.
- Test a local importer and an isolated PostgreSQL contract before enabling any referral UI.
- Keep real inputs and matching data out of public CI.

## Capabilities

### New Capabilities

- `referral-privacy` — test repository, import and account isolation boundaries.

### Modified Capabilities

None.

## Impact

Public CI runs synthetic cases. No feature rollout, production migration, private checkout or credentials.
