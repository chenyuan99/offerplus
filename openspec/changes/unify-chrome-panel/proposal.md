## Why

Issue #392 replaces the two-step toolbar flow before v0.2.0. Users need one verified destination for each active job.

## What Changes

Use the toolbar gesture to open or refresh the panel. Keep temporary access, separate review and write decisions, account recovery and keyboard access.

## Capabilities

### New Capabilities
- `panel-session` manages the visible tab, connection and pending draft.

### Modified Capabilities
- Update active Chrome, job panel and Owl’ffer contracts in place so earlier deltas no longer require a second surface.

## Impact

Extension UI, service worker, package tests, web help and store draft. No new permissions, API scopes or release version changes.
