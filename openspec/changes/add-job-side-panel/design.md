## Context

The popup already captures the active listing on demand. The existing history lookup picks one application even when several match exactly. The browser may keep a panel alive when a different tab becomes active.

## Goals and non-goals

Keep job identity visible, preserve explicit checks and bookmarking, and send only reviewed text. Private documents, drafts and history stay in the web workspace. Autofill and provider access are separate features.

## Decisions

Share one review UI with the popup. A short-lived in-memory handoff from the popup avoids scraping on panel startup. A tab or document change suspends actions until the user reviews the current tab. Use the captured listing and connection fingerprint for every command. Canonicalize supported application steps and require human confirmation when identity changes. Never read application fields.

Keep the existing transfer for older popup clients. Panel transfers require a checked destination and fresh approval. Recheck owner, exact match count and destination inside the write to prevent a stale check from overwriting another opportunity.

## Risks and rollout

A worker restart can lose the handoff. Offer manual review. Cross-origin navigation can remove temporary access. Reopen the toolbar to grant it. Deploy the guarded function before the API and client. Disable the panel entry point for rollback.

## Private workspace

Allow only the configured HTTPS web origin to connect. Pair the tab created by the panel with the checked job and extension session in memory. Verify a fresh grant against the signed-in user and exact live opportunity before each approved return. A one-use request ID prevents delayed replies from repopulating the panel. Clear the view on navigation, edits, disconnect or expiry. Opening a preview or selector only focuses the mounted workspace. Share limited identifiers, labels and job keyword results, never documents, source YAML, employer answers, descriptions or evidence excerpts.

Use the existing immutable employer event and checksum. Read and verify the original before explicitly binding the file, then reread the exact confirmation and bytes. A version-only confirmation may have a historical event pointer, so track the explicit file choice independently. On disagreement keep the existing receipt and offer inspection. The application link remains unchanged.
