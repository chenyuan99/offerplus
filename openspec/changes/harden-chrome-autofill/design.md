## Context

Workday can change URL and rendering independently. Chrome can defer injected work and timers beyond the life of a panel or session.

## Goals / Non-Goals

Recover current clues locally and bound consent through the last mutation. Keep existing permissions, protected questions, mappings and explicit replacement approval.

## Decisions

- Compare public labels and structured destinations on every read. Keep incomplete application clues separate from a verified posting. Keep the existing tab deadline through repeated navigation.
- Let the isolated script request permission for each index from the panel that dispatched the fill. Match sender and review, recheck the grant and snapshot, and inspect the DOM and deadline again after the reply. No service credential enters the script.
- Check the wall clock after preparing requests and after decoding responses. Track expiry independently of listing reads and serialize connection changes with cleanup.

## Risks / Trade-offs

Each approved field adds a check. If a check fails mid-fill, stop. Earlier edits can already have been autosaved by the site. Do not roll them back or submit the application.

## Migration

No persisted drafts or new permissions. Exercise reload of unpacked builds in an isolated Chromium profile. A signed update needs separate release verification.
