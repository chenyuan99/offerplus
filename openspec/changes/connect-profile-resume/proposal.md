## Why

ResumeGPT loads profile resume text, but Profile offers no editor for it. Users need one canonical source without overwriting job-specific versions.

## What Changes

- Add a profile resume text editor, with local text/Markdown/DOCX import and explicit save.
- Connect ResumeGPT to that editor and allow explicitly saving the working draft as the profile resume.
- Keep existing saved resume versions independent.

## Capabilities

### New Capabilities
- `profile-resume`: Shared canonical resume text between Profile and ResumeGPT.

## Impact

Frontend only; uses existing owner-scoped profile columns. No new database migration or AI call.
