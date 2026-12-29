# Design

## Context
Supabase stores one PKCE verifier and publishes session changes. An arbitrary app URL must never initiate OAuth exchange.

## Goals / Non-Goals
Use the existing project and provider identities. No email matching or client-side linking.

## Decisions
Serialize attempts on the main actor. Bind the browser completion to an ephemeral attempt ID with a deadline. Route new magic links through a dedicated host with a persisted expiry. Honor the old login host only for a legacy email marker stored by the previous client. The old marker has no timestamp, so Supabase enforces expiry and checks the original PKCE verifier. Clear both markers before another sign-in can replace the verifier. Keep credentials in Keychain. Validate tracker ownership before and after reads. Persist one tab scoped by account and reset it on sign-out.

## Risks / Trade-offs
Only enable the iOS build setting after verifying the web project and LinkedIn client, Supabase provider redirect and separate app redirects on signed hardware. WidgetKit controls timeline refresh timing. Disable the iOS setting and rebuild to roll back.
