## Context

The web adds user_id from Supabase Auth. The Swift client supplies its bearer token but the form omits user_id. The database checks auth.uid() = user_id before the event and usage triggers run.

## Decisions

Pass the signed-in tracker's immutable owner to the form. Verify it against the refreshable Supabase session before posting. Keep the owner fixed if the SDK obtains a different token during dispatch, so RLS rejects any mismatch. Check the returned fields against the immutable request and the current account. Accept the chosen date or its equivalent midnight UTC timestamp. Treat known row IDs as unconfirmed. Keep legacy nullable owners readable.

## Failure handling

Keep the draft on failure. A preflight session failure or an explicit server rejection allows manual retry. A transport error, malformed response or conflicting result might follow a commit. In that case block another submission from this form and reload the active list when the sheet closes. Check the account before and after loading and validate row ownership before publishing. A refresh failure offers a read-only retry. Never infer creation from similar rows or show a success notice during recovery.
