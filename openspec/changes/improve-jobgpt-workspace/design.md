## Context
Consent covers the exact content sent and clears after edits, mode changes and generation (#320).

## Goals / Non-Goals
Make the existing workflow easier to follow. Do not persist answers, relax consent or change the Edge Function.

## Decisions
Hold drafts in memory by mode inside the workspace, which remounts for each account. Insert a task starter before text the user wrote, and replace only an unedited starter. Keep the previous answer visible if a new generation fails. Match the sign-in destination against a fixed path and never render it. Keep the ten-minute tab-local return record from LinkedIn sign-in, extend it to Google and GitHub, and store only listed pages with validated identifiers. Revalidate on read.

## Risks / Trade-offs
An answer can be older than the prompt beside it after an edit. Drafts are lost when leaving the page. Magic links can open in another tab, so they still open the dashboard.
