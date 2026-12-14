## Why

Job seekers can see a referral button but cannot use it to follow up with a contact or track the outcome of a request.

## What Changes

- Add private contacts, selective Markdown import, and a request tracker linked to existing applications.
- Promote the tested database contract to a migration and keep cross-account isolation under test.
- Surface reminders in the tracker. Copy drafts only on demand.

## Capabilities

### New Capabilities

- `referral-manager`: Manage contacts, follow-ups and outcomes.

### Modified Capabilities

None.

## Impact

Authenticated web routes and Supabase tables. Apply the migration before releasing the web app. No contact data goes to AI, extensions, MCP or automatic messaging.
