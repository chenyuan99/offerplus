## Why

JobGPT, ResumeGPT, saved jobs and the application editor use different placeholders during initial loads. Saved jobs and the editor currently give no indication of what is loading.

## What Changes

- Give each pending workspace an immediate, descriptive label and show Owl’ffer only if the request takes at least 250 ms.
- Keep the optional semantic comparison inside its panel, with a smaller curious owl beside the status.

## Capabilities

### New Capabilities

- `workspace-loading` — loading feedback for AI workspaces, semantic comparison, saved jobs and the application editor.

### Modified Capabilities

None.

## Impact

Depends on the shared web loader from `add-owlffer-loader`. Only presentation and tests change. All queries, consent controls, save actions and generation buttons retain their behavior.
