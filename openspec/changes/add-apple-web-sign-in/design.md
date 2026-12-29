## Context

The original client accepted implicit redirects. All web sign-in returns now require a current request and use explicit exchange. The dashboard empty state provides first-application onboarding.

## Goals / Non-Goals

Preserve current methods and native nonce validation. No email lookup, merging, migration or linking controls.

## Decisions

Use Supabase OAuth with PKCE, a tab-local verifier, a short-lived attempt and a dedicated callback outside PublicRoute. Keep the existing destination allowlist. Reject late writes if another account or sign-out intervened. Remount protected content on owner change. Use provider identities for method labels and treat email and names as presentation only.

## Risks / Trade-offs

Disabled by default. Before enabling NEXT_PUBLIC_APPLE_WEB=true, verify the Services ID belongs to the existing primary App ID, the auth domain and HTTPS Supabase /auth/v1/callback are registered, and the web /auth/apple return with its attempt query is allowed. Keep the Services ID first and retain the native bundle ID in Supabase. Leave nonce validation enabled. Assign a renewal owner and reminder before secret expiry. Keep keys server-side.

Require independent product, design and engineering review and signed iOS to web continuity with normal and relay accounts, new registration and distinct identities. Block merge for any wrong-account result. Roll back by removing the web flag and rebuilding the website, without changing the provider.

## Shared attempts and empty accounts

A synchronous guard covers all methods, including implicit form submission. The active control remains focusable with aria-disabled and a live progress message. All alternative controls are disabled. Each provider uses a single-use tab-bound PKCE attempt. Keep the existing callback paths and allow the attempt query on /auth/callback as well as /auth/apple.

Correlate the completed method with the verified session and owner. The tracker uses the verified account email and omits a method when no matching session evidence exists. Linked methods remain profile information. Hide recovery details during a refresh and after any failed read.

## Email delivery across tabs

Use a fresh browser generation for each submission. Accept only the exact return route, generation and single PKCE code for a successfully sent request. The SDK owns a per-request verifier. A short-lived browser record stores purpose and expiry. Web Locks serialize consumption, the start of a new attempt and final guarded writes across tabs. Email links require the same browser storage partition, Web Crypto and Web Locks. The client used for email exchange has persistence and broadcasting disabled. Check generation, lifetime and absence of an existing session through the shared client's final storage write. Uncorrelated legacy links require fresh sign-in.

For recovery the SDK must also identify the recovery flow. Verify the returned user, then allow updates only through the isolated client for the lifetime of that form. Cancel, expiry, navigation and account changes dispose the form. Require a fresh sign-in after success. No hosted policy changes. Confirm hosted PKCE support and exact redirect allowlisting before rollout. The SDK owns the only durable copy of its standard verifier. Remove it after exchange, supersession or a failed send. The app stores no copy of tokens, passwords or addresses in mail state. The exchange adapter depends on the installed AuthClient storage and recovery indicator. Recheck both on SDK upgrades.

## Existing providers and rollback

The Apple switch controls only Apple entry. Before any web promotion, check the allowlisted HTTPS /auth/callback with its attempt query and PKCE code for Google, GitHub and LinkedIn OIDC individually. Check cancellation, Back, error, timeout, retry, account identity, approved returns, sign-out, replay and switching tabs for each. Check email PKCE, the mail query on /auth/callback and /auth/update-password, mail templates and rejection of old fragments. Require redaction of callback parameters in hosting logs.

If shared callbacks regress, stop the web rollout independently of the Apple setting. Restore the previously validated web bundle and its matching entry and callback assets together, invalidate stale shell caches and require fresh sign-in for pending attempts. Validate all three providers and mail isolation before reopening traffic. Do not restore the vulnerable implicit handler from the development comparison or either superseded candidate. If there is no rollback bundle with those protections, hold rollout and prepare a reviewed corrective web build. Leave native and provider settings unchanged.
