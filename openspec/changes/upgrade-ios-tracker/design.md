## Context

The tracker uses SwiftUI on iOS 16+, Supabase row-level security and an App Group shared with a widget.

## Goals / Non-Goals

Keep the current tracker actions and authentication. Use existing data and separate optional reads from the core list. Full resume editing and AI tools stay on the web.

## Decisions

Use native tabs, adaptive colors and a compact summary. Only employer identity may reach the logo provider. Reuse the authenticated tailor_listing RPC after review with expected_owner and an empty description. Share the existing short-lived App Group session with the extension. Read confirmation metadata on detail presentation and resume text on demand. Compare cooldown dates in UTC like the web and reconcile device reminders when records refresh.

## Risks / Trade-offs

A stale session requires opening the app again. A device offline during a web change may still receive a reminder to check eligibility. Apple distribution requires a provisioning profile for the new extension.
