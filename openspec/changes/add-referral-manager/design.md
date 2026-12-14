## Context

The existing importer is isolated. The application tracker and company pages already identify employers.

## Goals / Non-Goals

Support an owner-only address book and request pipeline. Exclude public discovery, sending messages and background notifications.

## Decisions

- Use the signed-in client with explicit owner filters and database row-level security. Key the workspace by account and discard previews on exit.
- Use router state for entry context. Match trimmed employer names without case sensitivity and resolve application IDs against the current account.
- Store follow-ups as calendar dates. Calculate reminders and stage totals from the current snapshot. Stage edits never change application status.
- Keep import preview local and use only synthetic inputs in tests.

## Risks / Trade-offs

The two trackers can diverge intentionally. Keep the association optional. Roll out SQL first and roll back the UI first to preserve saved data. Verify real account isolation with synthetic users before release.
