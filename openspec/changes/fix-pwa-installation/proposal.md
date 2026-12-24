# Proposal

## Why

Vercel returns the application HTML for both install icons and the offline document. A first visit also leaves the application bundles out of the offline cache.

## What Changes

- Serve install assets and correct the app shortcuts.
- Offer native installation or iOS instructions from the navigation.
- Precache public build files and provide a retry page for offline account routes.

## Capabilities

### New Capabilities

- `pwa` covers installation and offline launch.

### Modified Capabilities

None.

## Impact

The frontend build, Vercel routing, navigation and service worker change. No backend or account data migration is required.
