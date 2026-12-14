## Why

Fast requests can flash the hourglass. Longer sign-in flows can start a new animation at every route transition.

## What Changes

- Add a shared loading status with three sizes and delayed local artwork.
- Use the status for the dashboard's initial fetch and coordinate adjacent appearances within the React root.

## Capabilities

### New Capabilities

- `loader-feedback` defines when web loading artwork appears and plays.

### Modified Capabilities

None.

## Impact

React UI and behavioral tests only. Requests, navigation, storage and the iOS renderer are unchanged.
