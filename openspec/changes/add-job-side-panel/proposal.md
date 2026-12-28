## Why

A popup disappears when the applicant returns to the employer site. Similar roles and changed tabs make it easy to act on the wrong posting.

## What Changes

Keep the toolbar popup. Let the applicant open a narrow side panel for job checks, saving and reviewed handoff to ResumeGPT. Require a fresh review after navigation or an account change. Return only a user-approved summary of a signed-in ResumeGPT workspace. Keep private previews and explicit original-file confirmation in that workspace.

## Capabilities

### New Capabilities

- `job-side-panel` covers explicit opening, tab safety and transfer to a verified opportunity.

### Modified Capabilities

None.

## Impact

Chrome adds the sidePanel permission. A guarded Agent API operation checks the reviewed destination in the same database transaction as the transfer. Existing clients keep their current routes. Add an exact-origin connection for the configured OfferPlus web app and a separately scoped grant for summaries.
