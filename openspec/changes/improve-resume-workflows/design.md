## Context
Job and resume records are private. Confirmed submissions are separate from working drafts.

## Goals / Non-Goals
Support direct, reversible editing. Keep document parsing and text comparison local. Do not submit applications or overwrite versions.

## Decisions
Reuse the importer, existing owner filters and ID routes. Keep temporary drafts in memory per account and target. Prefer the draft in ResumeGPT and the submission in JobGPT unless an explicit version is requested. Reuse the shared scorer for all clients.

## Risks / Trade-offs
Boilerplate detection is conservative. Keep original text for review. Bound the work of comparing long versions. Discard ephemeral drafts when leaving the workspace.
