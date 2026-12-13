## Why

The application table hides Edit on phones, manual entries lose their posting links and date, and web counts include accepted jobs as active.

## What Changes

- The dashboard SHALL expose Edit for each role on phones and count pending applications separately from offers received.
- The web form SHALL save the chosen application date and optional job and company URLs.

## Capabilities

### New Capabilities

- `align-application-dashboard` covers align application dashboard.

## Impact

frontend/src/pages/Dashboard.tsx, frontend/src/components/ApplicationForm.tsx
