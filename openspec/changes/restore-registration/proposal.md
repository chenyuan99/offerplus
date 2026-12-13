## Why

Signed-out visitors see a blank page at /register because the auth widget uses a different React instance from its renderer.

## What Changes

- Share the app's React runtime with the registration widget.
- Keep sign-in and retry available if the widget fails to render.
- Exercise the built registration page and each entry point.

## Capabilities

### New Capabilities

- `registration` covers the signed-out registration form and recovery.

### Modified Capabilities

None.

## Impact

Frontend build, registration page and regression tests. No change to providers, credentials, database or redirects.
