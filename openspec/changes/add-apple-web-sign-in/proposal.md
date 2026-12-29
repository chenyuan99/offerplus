## Why

People who started on iOS need a way to reach the same tracker on the web, including those using Hide My Email.

## What Changes

Add an independently gated Apple choice to login and registration, protect callback and account transitions, and make account identity and tracker recovery clear. Bind shared email returns to the current request and isolate verified password recovery from the signed-in tracker.

## Capabilities

### New Capabilities

- `apple-web` covers website entry, identity continuity and recovery.

### Modified Capabilities

None.

## Impact

Web authentication, profile and dashboard only. No native, extension, database or provider changes.
