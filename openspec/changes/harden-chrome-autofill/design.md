## Context

Workday can change URL and rendering independently. Chrome can defer injected work and timers beyond the life of a panel or session.

## Goals / Non-Goals

Recover current clues locally and bound consent through the last mutation. Keep existing permissions, protected questions, mappings and explicit replacement approval.

## Decisions

- Compare public labels and structured destinations on every read. Keep incomplete application clues separate from a verified posting. Keep the existing tab deadline through repeated navigation.
- Bind the isolated script to the dispatching panel with a Chrome port scoped to the review, tab, frame and document. Abort the fill and disconnect the port on cancellation or loss of context. Chrome also disconnects it when the panel closes.
- Verify the grant and snapshot on each selected index and again when the renderer confirms receipt. Resume in a new task so queued disconnects can clear the isolated review. Check that exact review, the current DOM and the deadline at the edit. A stale reply cannot restore a cleared review or replace a newer one. No service credential enters the script.
- Check the wall clock after preparing requests and after decoding responses. Track expiry independently of listing reads and serialize connection changes with cleanup.

## Risks / Trade-offs

The additional grant and capture check per field adds latency. If a check fails mid-fill, stop. Earlier edits can already have been autosaved by the site. Do not roll them back or submit the application.

## Migration

No persisted drafts or new permissions. Exercise reload of unpacked builds in an isolated Chromium profile. A signed update needs separate release verification.
