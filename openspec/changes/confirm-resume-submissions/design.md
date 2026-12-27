## Context

A version may have several employer and recruiter events. An event ID identifies one submission.

## Goals / Non-Goals

Keep immutable bytes in the existing owner-only history. Do not infer historical duplicates or delete old rows.

## Decisions

Use an invoker RPC with explicit owner filters for both JWT and service callers. Serialize on the application, bind an action UUID to one payload, and never move the pointer on replay. Web confirmations without an event ID reuse the most recent matching employer history, with a text snapshot fallback. Retrieve bytes on demand and verify before export.

## Risks / Trade-offs

Version alone cannot disambiguate multiple prior receipts. Prefer explicit event identity and leave ambiguous historical confirmations without a file claim. Apply the migration before updating clients.
