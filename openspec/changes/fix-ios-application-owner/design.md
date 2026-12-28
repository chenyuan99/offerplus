## Context

The web adds user_id from Supabase Auth. The Swift client supplies its bearer token but the form omits user_id. The database checks auth.uid() = user_id before the event and usage triggers run.

## Decisions

Pass the signed-in tracker's immutable owner to the form. Verify it against the refreshable Supabase session before posting. Keep the owner fixed if the SDK obtains a different token during dispatch, so RLS rejects any mismatch. Check the returned fields against the immutable request and the current account. Match the whole date or timestamp before comparing it with midnight UTC on the chosen date. A valid prefix can hide a malformed response. Treat known row IDs as unconfirmed. Keep legacy nullable owners readable.

## Failure handling

Keep the draft and show recovery guidance above the keyboard. Allow manual retry after a preflight failure or a PostgreSQL permission denial (SQLSTATE 42501). The SDK can decode a message-only gateway timeout as a PostgREST error. Other errors after sending, malformed responses and conflicting results might follow a commit. In that case block another submission from this form and reload the active list when the sheet closes. Check the account before and after loading and validate row ownership before publishing. A refresh failure offers a read-only retry. Never infer creation from similar rows or show a success notice during recovery.

## Session recovery

Validate clock and offset bounds and require zero fractional digits before Foundation can round or normalize a timestamp. Keep a draft snapshot in app memory before awaiting the session so an account switch cannot discard it. Only the owner can reopen it. A preflight failure permits sign-in and manual retry. An ambiguous result stays blocked even after a successful read because a late commit, archive or stale read can hide a row. Check new submissions against unresolved drafts too. Discarding a local draft never deletes a database row. Process termination clears these in-memory notes. Durable retry would require a server-side idempotency contract.

## Notes and application dates

Reserve the feedback height outside the scrolling form. When Notes has focus and guidance appears, reveal the editor above it. Keep the guidance accessible and leave the keyboard available for edits.

Format application timestamps by their UTC day, including offsets that cross midnight. Parse date-only values as calendar days in UTC. The picker still encodes the selected local day. Keep confirmation validation separate from display formatting.
