## Why

A quick fetch can flash the hourglass before an application appears. Sign-in already has a greeting, so adding a second mascot below the form would compete with it.

## What Changes

- Keep status text visible from the beginning of a request. Show the waiting pose after 250 ms on the sign-in screen and tracker.
- Reuse the greeting slot during authentication and preserve the application list's loading row height.

## Capabilities

### New Capabilities

- `ios-loading` covers delayed loading artwork for sign-in and tracker fetches.

### Modified Capabilities

None.

## Impact

Changes affect the SwiftUI views and their standalone Swift tests. Authentication, application requests, the widget and the launch screen remain unchanged.
