## Context
Applications, saved jobs, referrals and resume versions already have owner IDs. Approval, sharing and employer submission represent separate decisions.

## Goals / Non-Goals
Reuse owner checks, immutable text snapshots and authenticated routes. Keep document processing local and never send applications or contact messages.

## Decisions
- Store approved career data using a versioned JSON schema and optimistic updates. Snapshot the role name with versions.
- Protect events and referral records with owner policies and composite foreign keys. Use immutable file bytes, checksums and explicit correction or deletion.
- Preview and verify local documents before download. Fail closed on unsupported characters.
- Route by ID. Require consent tied to the displayed excerpts. Keep historical context distinct from skill matching.

## Risks / Trade-offs
Text extraction cannot guarantee visual fidelity in every document viewer. Present a preview, report overflow and keep originals. Recheck the current selection after asynchronous reads.

## Migration Plan
Apply additive database changes before deploying clients. Older clients can continue using existing columns. Preserve event history on rollback.
