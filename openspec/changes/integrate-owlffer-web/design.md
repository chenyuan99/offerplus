## Context

The application form navigates back to the dashboard on save. The editor previously redirected through the homepage and did not verify that a row changed.

## Goals / Non-Goals

Use existing asynchronous state and confirmations. Avoid network calls for animation and preserve authentication, AI consent and the homepage layout. This change keeps the app icon unchanged.

## Decisions

- Use the shared component with its one-shot playback and reduced-motion support. Keep text next to every indicator.
- Pass only a notice category to the dashboard during navigation. Show it on push only so history traversal and reload cannot replay it. Clear transient confirmations and let users dismiss celebrations.
- Match the original application status when writing edits and require a returned row. A concurrent status change leaves the edit unsaved.

## Risks / Trade-offs

A stale edit requires reloading the application. Dashboard fetches never create celebrations, including after an offer is recorded on another device.
