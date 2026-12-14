## Why

Owl’ffer can acknowledge progress while preserving the job tracker’s focus. Incorrect feedback after a failed update or history navigation would undermine trust.

## What Changes

- Add a welcome, an empty tracker illustration and task-specific AI feedback.
- Show a brief save confirmation and a dismissible celebration for a confirmed offer transition.
- Keep action labels, consent, error messages and keyboard controls usable without motion.

## Capabilities

### New Capabilities

- `website-mascot` covers the public homepage, application tracker, JobGPT and ResumeGPT.

### Modified Capabilities

None.

## Impact

React views and tests depend on the shared Owlffer component. No new endpoints or persisted preferences are required.
