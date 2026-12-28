# Design

## Context

Use the Agent API on `develop` as the HTTP boundary. Its current authentication looks up hashed API keys. The local stdio MCP server uses a Supabase user token. Keep both integrations working while adding extension credentials.

## Goals / Non-Goals

Capture one selected posting and evaluate it without continuous site access. Keep bookmarks distinct from applications. Release 0.1 has no dependency on hosted MCP, background browsing, resume access or automated submission.

## Decisions

### Browser boundaries

Build `extension/` independently with WXT. Share typed job and message contracts across the side panel, service worker and extractors. Keep the web router and web Supabase session out of the bundle. Use the active tab to inject a bounded extractor only on invocation. Prefer a platform identifier, then structured data and manual correction. Render untrusted fields as text.

Bind results to the tab, document, current job identity and request ID. Discard stale messages on job changes, including same-document navigation. Validate message shape and sender. Only trusted extension UI may initiate writes. Restrict worker requests to configured operations on the API origin.

### Authentication

Use `chrome.identity.launchWebAuthFlow` and a web consent route backed by Supabase Auth. Bind a short-lived, single-use code to the approved account, exact registered callback and PKCE challenge. Verify state in the worker. Exchange the code at `POST /auth/extension/exchange`. Store the scoped token in trusted `chrome.storage.session` contexts. Reauthorize after expiry. Keep preferences separate.

Enforce application read/create, bookmark read/write, cooldown read and H-1B read scopes per operation. Only allow the extension routes needed for these actions. Derive ownership server-side and reject foreign identifiers. Provide web revocation and clear local state on logout or invalidation. Reuse compatible hosted MCP authorization work if available without sharing client credentials or delaying the pilot.

### Data and API boundaries

| Operation | Implementation plan |
|---|---|
| `GET` and `POST /saved-jobs` | Store owner, normalized job identity, display fields, source, timestamps and optional application reference. Apply owner RLS and explicit caller filters on privileged queries. |
| `POST /saved-jobs/:id/apply` | Record a confirmed past submission in one transaction. Lock the bookmark, check existing live matches, insert or return the linked application, and preserve the existing event audit trail. |
| `POST /jobs/check` | Combine owner-scoped prior records and saved status with existing cooldown logic and an H-1B summary. Distinguish unavailable checks from empty results. Never create records on reads. |
| `GET /h1b/employer-summary` | Share the aggregate behind job checks and the future MCP tool. Count matched filings over a stated period and expose ambiguous matches separately. |

Key bookmarks by owner plus platform, tenant and posting ID when available. Also enforce owner-scoped canonical URL uniqueness. Preserve job-identifying query parameters, remove tracking parameters and compare legacy application URLs. A capped application search cannot prove absence. Conflicting identities require review. Keep listing sponsorship classification local and send only the minimal job metadata needed for checks and saves.

### Web and MCP

Add a private saved list, account grant management and dashboard refresh on focus. Link to the existing edit route and H-1B employer filter. Preserve the existing `applications` status model. For 0.2, reuse the resume matching endpoint and share job operations with MCP through authenticated adapters. The browser never connects to local stdio.

## Risks / Trade-offs

- Site markup can change independently. Keep sanitized fixtures, per-site disable controls and manual correction.
- The Agent API uses privileged database access. Test caller filters as well as RLS with two accounts.
- Use unique migration versions and rerunnable transactional SQL on a representative base schema. Deploy database changes, API, web and extension in that order. Disable extension grants or writes for rollback while preserving records.
