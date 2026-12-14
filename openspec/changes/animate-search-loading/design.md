## Context

Discovery already uses the magnifying glass for no matches. Replaying the same motion when a response arrives could make a completed search look busy.

## Goals / Non-Goals

Give every pending view a descriptive status and retain the current request and retry behavior. Keep export progress and filter controls unchanged.

## Decisions

Use the shared loader at page size for full-page waits and section size for filing results. Let it handle the delay, cancellation and reduced motion. The shared motion boundary prevents a second animation when an empty result follows a visible loader. Preserve existing motion for local filtering of populated lists.

## Risks / Trade-offs

The filing hook distinguishes typing from fetching. The existing query debounce still marks the controls busy, but only an active fetch can start the animation delay. Results can interrupt playback at any time.
