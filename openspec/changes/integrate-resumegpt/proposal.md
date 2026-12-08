# Proposal

## Why
ResumeGPT contains early resume matching and parsing experiments, while OfferPlus already maintains authenticated resume extraction, job tracking and agent tools. Consolidate the usable features to avoid maintaining two applications and make job-fit analysis practical in the job search workflow.

## What Changes
- Add an authenticated ResumeGPT workspace for lexical job matching, keyword explanations, multi-job ranking and optional AI guidance.
- Add named, user-owned resume text versions and link saved versions and match scores to tracked applications.
- Add optional embedding similarity via an authenticated server-side provider and expose deterministic matching in Agent API and MCP.
- Port regression behavior from the legacy implementation using synthetic data, document differences and verify retention gates before retiring the original repository.

## Capabilities
### New Capabilities
- `resume-analysis`: user-owned resume analysis, matching, tailoring, version management and agent access.
### Modified Capabilities
None. Existing JobGPT, cooldown and application behaviors remain supported.

## Impact
React frontend, shared TypeScript logic, Supabase Edge Functions and migration, MCP, API contract, CI and requirement traceability. No old Django runtime, notebook datasets or trained model assets are imported. Repository retirement is a separate post-deployment step.
