# OfferPlus Job Tracker 1.0.0 (3)

## Before distributing

1. Enable Sign in with Apple on the Apple Developer identifier `io.offerplus`. Refresh signing profiles for the app. Preserve `group.io.offerplus` on the app, widget and Share Extension. Verify the signed app has the `Default` Apple sign-in entitlement.
2. Enable Apple in the hosted Supabase Auth project with `io.offerplus` in the allowed client IDs. Keep nonce checks enabled. The app sends an Apple identity token and single-use nonce. It does not retain Apple authorization codes or Apple refresh tokens. The app explains how to disconnect Apple after deletion. See [Apple TN3194](https://developer.apple.com/documentation/technotes/tn3194-handling-account-deletions-and-revoking-tokens-for-sign-in-with-apple) and [Supabase Apple configuration](https://supabase.com/docs/guides/auth/social-login/auth-apple).
3. Confirm the public Auth settings list Apple and Google. GitHub is optional. The sign-in screen only presents enabled social providers. Allow exactly `io.offerplus://login-callback` for system OAuth and `io.offerplus://email-callback` for new passwordless email links before deploying this client. Keep the first URL available for existing clients and pending pre-upgrade email links. The upgraded client uses it for email only with the old pending marker and original PKCE verifier.
4. Apply `20261225010000_store_account_deletion.sql`, then deploy the `delete-account` Edge Function with JWT verification. Use only server-provided Supabase secrets. Verify with a disposable account before releasing. An expired session must receive a request to sign in again. Refreshing a token doesn't reset the 15-minute window.
5. Publish [support](https://www.offerplus.io/support) and [privacy](https://www.offerplus.io/privacy). Check both links and [terms](https://www.offerplus.io/terms) signed out. Verify the support mailbox receives mail, the privacy retention periods match production settings and the [Logo.dev plan](https://www.logo.dev/pricing) covers expected use.
6. Archive all three targets with build 3. Verify the Home Screen label, extension provisioning and privacy report. Review App Store Connect disclosures for linked email, user IDs, job and résumé content, and account-linked product interactions. Check actual provider profile fields and SDK data before publishing the labels.

## Test with disposable data

- Upgrade from build 2 and confirm the same account remains signed in. Inspect only key names to verify the legacy App Group access token is gone. Share a test HTTPS listing, refresh the widget and switch accounts. Check that the old account’s jobs and reminders disappear.
- On a signed iPhone, sign in with Apple using Hide My Email, cancel and retry. Exercise enabled OAuth providers, password and email links. Disable employer logos and verify initials replace logos.
- Add synthetic applications, archived rows, saved jobs, reminders, documents and résumés. Cancel deletion, then repeat with a new session and complete deletion. Verify the Auth user, application history, files, linked data, counters and local extension session are gone. Verify a second account remains unchanged.
- Storage deletion precedes Auth deletion. If an operation fails after some files are removed, retry with the same user. Inspect server errors privately. Never include tokens, names or document contents in diagnostics.

## App Review preparation

Use an active dedicated demo account with synthetic data and password access. Put credentials only in App Review Information. Include instructions for the Share Extension, widget, logo switch and account deletion. Use fictional data for public screenshots. Test on physical devices before submission.

Suggested subtitle — Track jobs and interviews

Suggested description — Keep your job search organized across iPhone and the web. Save job links from Safari, track applications and see which interviews need preparation. Check the résumé you submitted, set reminders for when you can reapply and see upcoming assessments on your Home Screen.

## LinkedIn iOS rollout

Leave `OFFERPLUS_IOS_LINKEDIN = NO` in Build.xcconfig. The row also requires `external.linkedin_oidc` to be true. Use a local build override of `YES` only for approved verification. Confirm that iOS and web share the Supabase project and LinkedIn OIDC client. The approved HTTPS provider return is the project's Supabase `/auth/v1/callback`, separate from the two exact app URLs above. Keep provider credentials server-side. Check the provider's sign-in scopes and account linking policy. No contacts, publishing or manually joining accounts by email.

Before enabling distribution, use an authorized signed device to verify a web account's UUID and unique application on iOS. Check a fresh identity, an unlinked identity, cancellation, denial, session restoration, refresh, VoiceOver and largest text, then sign out and switch accounts. Check the shared Keychain group, widget timeline and a Share Extension opened before the switch. Any wrong account or stale data blocks rollout. Recheck Apple, Google, GitHub, password and email links. Roll back with a new build setting only `OFFERPLUS_IOS_LINKEDIN` to `NO`. This build-time switch does not disable installed versions remotely. It leaves the shared callback, storage, tracker and extension safeguards in place. Keep both app URLs and the hosted provider return during rollback. Older binaries request and recognize only the original login URL. If a user downgrades after requesting a new-style email link, request a fresh link in the older client. A full rollback of shared authentication changes requires a separately validated build.
