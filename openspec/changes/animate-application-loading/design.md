## Context

Both platforms already render the H8 hourglass locally and have a separate calm illustration for a confirmed empty tracker.

## Goals / Non-Goals

Make the active fetch identifiable, including when movement is disabled. Keep the existing data flow and controls.

## Decisions

Use the current loading branches. The waiting pose plays one 3.2 second cycle and stays still if the request takes longer. Reduced motion shows the still from the start. The label remains readable independently of the decorative artwork. Neither renderer controls the request lifetime.

## Risks / Trade-offs

A fast load can end mid-animation. Showing the result immediately takes priority. Keep populated web refreshes in place and preserve iOS pull-to-refresh.
