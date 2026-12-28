## Context

The popup already captures the active listing on demand. The existing history lookup picks one application even when several match exactly. The browser may keep a panel alive when a different tab becomes active.

## Goals and non-goals

Keep job identity visible, preserve explicit checks and bookmarking, and send only reviewed text. Private documents, drafts and history stay in the web workspace. This stage excludes résumé restoration, file confirmations, autofill and provider access.

## Decisions

Share one review UI with the popup. A short-lived in-memory handoff from the popup avoids scraping on panel startup. A tab or document change suspends actions until the user reviews the current tab. Use the captured listing and connection fingerprint for every command. Canonicalize supported application steps and require human confirmation when identity changes. Never read application fields.

Keep the existing transfer for older popup clients. Panel transfers require a checked destination and fresh approval. Recheck owner, exact match count and destination inside the write to prevent a stale check from overwriting another opportunity.

## Risks and rollout

A worker restart can lose the handoff. Offer manual review. Cross-origin navigation can remove temporary access. Reopen the toolbar to grant it. Deploy the guarded function before the API and client. Disable the panel entry point for rollback.
