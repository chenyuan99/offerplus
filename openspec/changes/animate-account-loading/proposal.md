## Why

Public pages and the profile start with an unlabeled spinner. Users checking their session or completing sign-in also see different spinners for consecutive steps.

## What Changes

- Show immediate status text and a delayed Owl’ffer pose during public startup, protected route checks, sign-in callbacks and initial profile loading.
- Keep redirects, authentication errors and profile actions independent of playback.

## Capabilities

### New Capabilities

- `account-loading` covers web session and profile loading feedback.

### Modified Capabilities

None.

## Impact

The web routes use the shared loader from `add-owlffer-loader`. No new assets, dependencies or authentication requests are needed.
