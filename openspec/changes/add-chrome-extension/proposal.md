# Proposal

## Why

Users currently have to leave a listing to check their history or record a job. The Agent API defaults a new application to applied. Reusing that operation for bookmarks would distort the dashboard.

## What Changes

- Add an on-demand Manifest V3 side panel for LinkedIn, Greenhouse, Lever, Workday and structured job pages.
- Connect through the OfferPlus website with scoped, revocable access.
- Add private saved jobs and a confirmed conversion to a tracked application.
- Display duplicate matches, cooldowns, historical H-1B filings and the listing's own sponsorship language.

## Capabilities

### New Capabilities

- `chrome-extension` covers the user journey from capture through tracking in release 0.1.

## Impact

New extension build, web authorization and saved jobs views, additive Supabase migrations, Agent API routes and browser CI. Preserve existing clients and credentials. The [roadmap](../../../docs/Chrome-Extension-Roadmap.md) schedules resume analysis and MCP tools for separate follow-up changes. Autofill and employer submission are excluded.
