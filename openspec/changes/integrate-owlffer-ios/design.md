## Context

The iOS app adds applications through a sheet. Edits, rejection and undo update the same dashboard model. An offer in a fetched list may already have been seen.

## Decisions

- Show the shared decorative view alongside existing sign-in and empty-state text. Preserve the separate retry and filtered states.
- Require the saved row from Supabase. Check the original status on edits so a concurrent change cannot count as a new milestone. Unknown legacy statuses have no reliable raw value to compare, so skip their milestone feedback.
- Return a transient event only from confirmed form callbacks. Keep refresh and undo outside this path. The dashboard owns dismissal and the optional success haptic.
- Follow Reduce Motion through the shared component and disable offer haptics when requested.

## Risks

A stale edit can fail. Keep the editor open with an error in that case. Keep the offer text readable without motion and the rejection undo controls accessible while the banner is visible.
