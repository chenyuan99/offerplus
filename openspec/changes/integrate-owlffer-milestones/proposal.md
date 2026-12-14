## Why

The web tracker misses interview feedback. Both clients can distinguish accepting an offer from receiving it. A user recording a rejection should keep access to the existing next action.

## What Changes

- Show the discovery pose for web interviews and a graduation cap for acceptance on both platforms.
- Acknowledge a rejection quietly and keep the iOS Undo control available.
- Keep these responses tied to a confirmed change in status.

## Capabilities

### New Capabilities
- `transition-feedback` — feedback for confirmed status transitions.

### Modified Capabilities
None.

## Impact

The web editor and the iOS tracker use the extended Owl’ffer renderers. No schema changes, new services or extra writes are required.
