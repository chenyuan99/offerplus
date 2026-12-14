## Why

The web and iOS trackers use generic spinners for the application list. A short hourglass animation can reuse the existing mascot while the visible label explains what is being loaded.

## What Changes

- Replace the web dashboard spinner and the iOS list loading row with the waiting pose and loading text.
- Reuse the existing static and one-shot playback modes. Preserve the current request, retry and refresh behavior.

## Capabilities

### New Capabilities
- `tracker-loading` — accessible application loading feedback.

### Modified Capabilities
None.

## Impact

Only the dashboard UI and its tests change. No new assets, dependencies or network requests are needed.
