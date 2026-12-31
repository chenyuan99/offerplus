## Why

An inherited finding can block an unrelated edit. A clean final diff can also hide a disclosure in an intermediate commit. Routine checks need to distinguish what each change introduces from what the destination already shares.

## What Changes

- Add local publication and offline release checks and exercise them in disposable Git repositories.
- Check the staged diff and every newly published commit and ref against verified baselines. Keep full-history audits separate.
- Test a local importer and an isolated PostgreSQL contract before enabling any referral UI.
- Keep real inputs and matching data out of public CI.

## Capabilities

### New Capabilities

- `referral-privacy` — test repository, import and account isolation boundaries.

### Modified Capabilities

None.

## Impact

Public CI runs synthetic cases. No feature rollout, production migration, private checkout or credentials.
