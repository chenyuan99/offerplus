## Context

The five new Owl’ffer designs need downloadable previews and stills for review without committing binary files to the public repository.

## Goals / Non-Goals

Add an offline vector renderer, packaging script, image checks and a CI artifact for H7 through H11. This change does not alter account data or application state.

## Decisions

Draw each pose at 25 frames per second for one 80-frame cycle. Build two sizes for small placements and large previews. Review the five poses together in a contact sheet.

## Risks / Trade-offs

Native drawing and palette conversion can vary slightly between platforms. Check decoded dimensions, timing and representative frames rather than file hashes.
