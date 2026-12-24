## Context
Vercel Hobby supplies traffic. Existing bookmark rows show only surviving first sources.

## Goals / Non-Goals
Measure signed-in usage and successful writes. Exclude anonymous tracking, CLI browsing, free-form metadata and individual activity feeds.

## Decisions
Count durable changes with triggers. Use an authenticated, allowlisted RPC for actions that lack a durable write. Keep the UTC day, action, account UUID and total for distinct counts. Expire old days on writes and cascade account removal. Give operators a private SQL report. Identify the submitting channel at the agent boundary because conflict updates preserve the initial source.

## Risks / Trade-offs
Client events may be missing or inflated. They are directional signals only. A repeated bookmark may be an intentional save. Concurrent actions update the same counter atomically. No historical reconstruction.
