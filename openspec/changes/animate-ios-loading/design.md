## Context

The tracker already shows the hourglass during fetches. The sign-in form shows a greeting above the fields and a separate progress indicator during sign-in.

## Goals / Non-Goals

Keep progress readable immediately and reserve one artwork slot per screen. Preserve the current authentication methods, retries, refresh controls and form disabling rules.

## Decisions

Drive a SwiftUI task from the existing pending flag. Only the illustration waits for 250 ms. SwiftUI cancels the task when the flag changes or the loading row disappears. Keep the greeting in place during a quick sign-in. After a longer attempt, restore it as a still so a failed sign-in does not replay the welcome animation.

Use the existing decorative OwlfferView for one pass or the Reduce Motion still. Keep the status beside the sign-in fields so it remains visible if the greeting scrolls out of view. Maintain the tracker's 72-point illustration slot while the task sleeps.

## Risks / Trade-offs

The loading row may show a short blank space above its label. Reserving the slot prevents the label from moving when the hourglass appears. Request completion always takes priority over finishing playback.
