# Proposal

## Why

The Swelist README points at a public guide. The proposed OfferPlus address currently falls through to dashboard sign-in.

## What Changes

Serve a reviewed static export of the Swelist guide, its icons and its narrated demo at both public URLs. Stage the old host's forwarding independently after release verification.

## Capabilities

### New Capabilities

- `public-swelist` covers the public guide and its static routing boundary.

## Impact

OfferPlus static assets, route configuration, sitemap and tests. Swelist owns the content and the separately held bookmark transition. No CLI, database, sign-in or app route changes.
