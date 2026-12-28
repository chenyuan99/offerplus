## Why

Add Application sends no owner on iOS. The applications table has no owner default and requires the authenticated user's UUID on insert, so valid submissions fail with 42501.

## What Changes

Bind each new application to the account that opened the form and check that account at submission and confirmation.

## Capabilities

### New Capabilities

- `ios-application-creation` covers authenticated creation and account changes.

## Impact

Only the Swift tracker and its tests change. Existing database policies and web behavior stay in place.
