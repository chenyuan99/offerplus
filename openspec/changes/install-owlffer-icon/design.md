## Context
The existing Vite plugin renders SVG artwork into fixed-size PNGs and the service worker precaches those assets.

## Goals / Non-Goals
Keep Owl’ffer recognizable at tab size and in a circular crop. No new app identity, network dependency or motion.

## Decisions
Adapt the calm face with larger features for small sizes. Use a rounded standard icon and a full-bleed maskable variant with extra space. Keep the existing PNG dimensions and exact-byte artifact checking.

## Risks / Trade-offs
Installed devices control refresh timing. Use distinct asset URLs and test the production manifest, PNGs and offline cache. Keep the manifest URL and app ID stable.
