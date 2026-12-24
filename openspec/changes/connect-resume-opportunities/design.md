## Context
A bookmark can precede an application. The current resume link is mutable and provides no evidence of submission.

## Goals / Non-Goals
Reuse identity and immutable versions. Keep extension capture unchanged and exclude binary storage and employer submission.

## Decisions
Use ID-only routes, owner-filtered reads and composite foreign keys. Reuse bookmark context once an application exists. Rank with the shared local matcher. Confirm a saved version explicitly and protect the confirmed text against draft deletion. Send job and resume evidence through the consent-gated JobGPT endpoint.

## Risks / Trade-offs
Text does not preserve document formatting. Label this limitation. Deploy the migration before the UI. A missing job must never fall back to another job.
