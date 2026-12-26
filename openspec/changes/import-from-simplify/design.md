# Design

## Context
See proposal.md. The current React dashboard reads Supabase applications. Issue #52 defines the supported CSV headers. csv-parse is already installed for scripts.

## Goals / Non-Goals
Goals: predictable mapping, preview before writes, account isolation, actionable failures and safe sequential retries.
Non-goals: live sync, credentials, attachments, updating existing applications or guessing undocumented API formats.

## Decisions
Use csv-parse's browser sync entry instead of a hand-written CSV parser. Limit files to 2 MiB and 2,000 records. Require job title, status and applied date headers; company name or company URL must identify each company. Links are optional but must be absolute HTTP(S) when provided. Accept ISO dates and timestamps with an explicit time zone, US M/D/YYYY and the JS date representation used in the sample. Reject unsupported/invalid dates and unknown statuses.

Compare canonical job URLs (ignore ordinary page anchors, trailing slashes and tracking parameters, preserve hash routes and job identifiers); absent URLs fall back to company/title/UTC date. Read all existing identities in paged user-scoped queries, then insert at most 2,000 records in one atomic request. Never spread CSV ownership fields into inserts. Bind the preview to the current session. Verify the owner at confirmation and again immediately before writing. Show failure without success; retries query existing records again.

## Risks / Trade-offs
Concurrent imports in different tabs can race without a database uniqueness constraint; UI prevents repeated submission in the same flow. No schema change because historical duplicates may exist. Unknown Simplify export variants fail explicitly and supported aliases are documented. Client CSV content stays local until confirmation; preview uses text rendering.

## Migration Plan
Deploy frontend only; rollback frontend change. No migration.
