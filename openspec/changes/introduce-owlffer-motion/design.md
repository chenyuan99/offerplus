## Context
Owl’ffer has six approved poses. All four clients need the same silhouette and colors at different sizes.

## Goals / Non-Goals
Maintain a small local implementation with bounded playback. Screen integration is tracked separately for each client.

## Decisions
Use inline SVG with scoped CSS in React and a SwiftUI Canvas with a finite schedule on Apple platforms. Keep geometry in a 1000-unit coordinate space with a double-circle face. Poses have independent representative stills. Decorative artwork never carries a status by itself.

## Risks / Trade-offs
Two renderers can drift. Check posture, color, small sizes and timing together when editing them. Keep the six primary names stable. Product feedback must survive motion being turned off.
