## Why

A popup disappears when the applicant returns to the employer site. Similar roles and changed tabs make it easy to act on the wrong posting.

## What Changes

Keep the toolbar popup. Let the applicant open a narrow side panel for job checks, saving and reviewed handoff to ResumeGPT. Require a fresh review after navigation or an account change.

## Capabilities

### New Capabilities

- `job-side-panel` covers explicit opening, tab safety and transfer to a verified opportunity.

### Modified Capabilities

None.

## Impact

Chrome adds the sidePanel permission. A guarded Agent API operation checks the reviewed destination in the same database transaction as the transfer. Existing clients keep their current routes.
