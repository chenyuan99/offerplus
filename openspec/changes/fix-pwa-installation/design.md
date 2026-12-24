# Design

## Context

The Vercel catch-all serves HTML for public files. The existing worker saves every navigation under one cache key, including interview and authentication pages.

## Goals / Non-Goals

Support installation, updates and a useful first offline launch. Account data, authentication and edits require connectivity.

## Decisions

- Serve icons and the offline document before the SPA fallback. Preserve interview routing and let the dedicated worker route set revalidation headers.
- Inject build revisions into a Workbox precache at build time. Use the existing registration URL and let updates wait until old tabs close to avoid mixing releases. An explicit file list limits caching to build artifacts.
- Fetch navigations online first to preserve prerendered pages. Fall back to the cached shell at the root and to a self-contained retry document for other pages.
- Listen for installation events in the shared navigation. Show instructions on iOS where native prompts are unavailable.
- Render the two reviewed SVGs at build time with a pinned renderer. The release privacy check verifies each PNG by path and SHA-256. Artwork or renderer changes require reviewing the new output before updating those digests.

## Risks / Trade-offs

- Installed apps can keep an older build open. Reopening after all clients close activates a waiting update.
- Mobile emulation cannot verify the OS launcher. Include a physical-device smoke test in the PR.

## Migration Plan

Deploy with the existing worker scope. Remove only the legacy OfferPlus cache on activation. Reverting the release restores the previous worker at the same URL.
