## Context

The web adds user_id from Supabase Auth. The Swift client supplies its bearer token but the form omits user_id. The database checks auth.uid() = user_id before the event and usage triggers run.

## Decisions

Pass the signed-in tracker's immutable owner to the form. Verify it against the refreshable Supabase session before posting. Keep the owner fixed if the SDK obtains a different token during dispatch, so RLS rejects any mismatch. Check the returned row and active account before acknowledging success. Keep legacy nullable owners readable.

## Failure handling

Leave the form available on failure. A lost response can follow a committed write, so advise checking the tracker before retrying and never automatically resubmit.
