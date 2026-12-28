## Context

Chrome can populate a saved ID through either a history check or a direct save. Widget snapshots may contain cached records when the user has signed out.

## Goals / Non-Goals

Distinguish fresh feedback from existing records and prioritize signed-out privacy. Keep the toolbar icon, app icon and refresh schedule unchanged.

## Decisions

- Bind the side panel pose to the source of the saved ID. A history result stays quiet. Clear feedback on a listing change and keep the text confirmation.
- Resolve shared React imports against the extension installation to support a clean extension-only build.
- Select the widget prompt before rendering any data across all supported sizes. Disable playback for both prompts.

## Risks / Trade-offs

A component shared across build roots needs an extension-only bundling check. A stale widget snapshot needs a signed-out regression case even if the usual sign-out path also clears storage.
