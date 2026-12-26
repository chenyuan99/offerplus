## Context

The login page is custom and registration uses Supabase Auth UI. Both return through the existing Supabase client.

## Goals / Non-Goals

Authenticate with LinkedIn. Do not import contacts, post content, or request messaging permissions.

## Decisions

Use the public provider settings for discovery and the existing OAuth callback. Only a listed destination (referrals, or JobGPT with validated identifiers) sets a ten-minute tab-local expiry. Ignore arbitrary return URLs. Provider discovery failures leave other login methods usable.

## Risks / Trade-offs

Provider configuration or availability can change after discovery. Keep errors generic, support retries and test with mocked provider endpoints. Real identity consent remains with the user.
