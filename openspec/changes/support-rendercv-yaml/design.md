## Context
ResumeGPT compares text and links immutable versions to applications. The static web app cannot execute the Python renderer.

## Decisions
Keep UTF-8 source in a nullable column on the same RLS-protected row. Keep projections for existing text consumers. Validate before accepting a draft and use scalar ranges for localized edits. Separate draft state from saved exports. Keep history on the existing original-file path.

Route explicit validation and PDF requests to a same-origin gateway. Verify the bearer token with Supabase Auth and pipe the bounded body to a disposable, networkless container with no host mounts. Use the official CLI as schema authority. Reject external resources and custom themes. Validate output paths and switches by type and discard the entire render command in the temporary CLI input. Never log the body or CLI diagnostics.

## Risks and rollout
Provision the gateway and image and apply the additive migration before enabling the client. Old clients ignore the column. Unavailable rendering leaves plain workflows and saved source downloads usable. Preserve rows on rollback.

## Verification
Use CI analysis because automatic SonarCloud analysis cannot import test reports. Collect Vitest V8 LCOV including the shared comparison outside the frontend and coverage.py branch XML for the renderer. Validate paths and executed lines before scanning. Forks run the tests and report checks without access to the analysis credential.

Run tests without OIDC. Pass only the two checked reports to a fresh scanner job, outside the source tree. On trusted default-branch pushes and same-repository pull requests targeting that branch, use a project-scoped ephemeral token for the scan step. The SonarCloud organization must enable GitHub secretless analysis and the project must use CI analysis with its main branch aligned to develop. Organization trust extends to other workflows in bound repositories, so review who has write access before enabling it.
