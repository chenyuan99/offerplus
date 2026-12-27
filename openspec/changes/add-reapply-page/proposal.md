## Why
The cooldown form sits above the application list and pushes it down the dashboard, while a recorded cooldown never appears beside the applications it affects.

## What Changes
Move cooldown management to a Reapply page. On the dashboard, tag applications with a current cooldown and offer "Set cooldown" on rejected ones.

## Capabilities
### New Capabilities
- `reapply-page` — manage cooldowns on their own page and see them beside matching applications.

### Modified Capabilities
- `employer-cooldowns` — the display and edit controls move from the dashboard to the Reapply page.

## Impact
React dashboard, navigation and homepage link. No API, database or agent changes.
