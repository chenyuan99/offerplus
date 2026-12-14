## Why

People who use LinkedIn to find jobs should be able to sign in from either account entry point.

## What Changes

- Add one shared LinkedIn control to login and registration, using the enabled Supabase OIDC provider.
- Retain a short-lived return to the referral manager when that page started the sign-in.

## Capabilities

### New Capabilities

- `linkedin-login`: Offer LinkedIn authentication only when configured.

### Modified Capabilities

None.

## Impact

Web authentication and provider configuration. No LinkedIn secret, application data or contact list is needed in the frontend.
