## Why

JobGPT uses an independent upload flow and direct browser OpenAI requests. Its resume is not connected to the shared canonical profile and a production generation smoke test failed.

## What Changes

- Load the owner-scoped canonical profile resume; include it only with the user's explicit choice.
- Use existing Profile import/edit settings instead of the legacy upload path.
- Route JobGPT generation through an authenticated Supabase Edge Function with server-only OpenAI credentials.

## Capabilities

### New Capabilities
- `jobgpt-integration`: shared resume context and protected AI generation.

## Impact

Frontend, new Edge Function, tests and traceability; no schema migration. The existing three modes remain available.
