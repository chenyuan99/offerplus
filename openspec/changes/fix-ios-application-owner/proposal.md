## Why

Add Application sends no owner on iOS. The applications table has no owner default and requires the authenticated user's UUID on insert, so valid submissions fail with 42501.

## What Changes

Bind each new application to the account that opened the form. Check required details and validate the returned fields before acknowledging a save. Refresh the original tracker after an uncertain result.

## Capabilities

### New Capabilities

- `ios-application-creation` covers authenticated creation and account changes.

## Impact

The Swift tracker, tests and Swift coverage reporting change. Existing database policies and web behavior stay in place.
