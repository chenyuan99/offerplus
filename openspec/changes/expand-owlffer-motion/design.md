## Context

The product needs the same five new expressions across React and Apple surfaces, including users who prefer still artwork.

## Goals / Non-Goals

Extend both existing renderers with H7 through H11. Retain the six earlier poses and the Chrome save nod. This change does not alter account data or application state.

## Decisions

Keep the existing 1,000-unit drawing space and finite 3.2 second cycle. Use a lens, hourglass, envelope, raised wing and cap for the five poses. Keep text outside the decorative renderer.

## Risks / Trade-offs

The vector implementations may differ in interpolation. Compare pose identity, color, timing and the static version across both platforms.
