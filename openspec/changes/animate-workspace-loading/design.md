## Context

Each workspace already knows when a request is pending. The loader can use that signal without adding a second request lifecycle.

## Goals / Non-Goals

Keep text visible immediately and let users see results as soon as they arrive. Leave profile resume loading, AI generation and saving controls as they are.

## Decisions

Use the shared loader for its delay, reduced motion support and decorative pose. Choose curious for AI and waiting for record retrieval. Use the small variant for the optional comparison so the action stays in place. Keep the saved jobs loader inside the existing first-load branch so refreshing on focus preserves visible rows.

## Risks / Trade-offs

A slow request can complete partway through playback. Unmounting the loader immediately prevents stale feedback from covering errors or delaying the next action.
