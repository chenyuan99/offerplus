## Why

Small surfaces need clear, quiet feedback. Chrome can show the difference between a save just confirmed and a bookmark found in history. Widgets should remain legible with no applications to display.

## What Changes

- Use the shared Owl’ffer component in the extension header and acknowledge a confirmed save once.
- Show static artwork with the existing sign-in and empty-state messages on iOS widgets.
- Retain the existing extension permissions, user actions, widget timeline and app icons.

## Capabilities

### New Capabilities

- `companion-feedback` — side panel save feedback and static widget prompts.

### Modified Capabilities

None.

## Impact

The side panel imports shared React artwork and the widget target includes the shared SwiftUI view. No changes to services, data formats or entitlements.
