## Why

OfferPlus uses light-only surfaces and text colors, making night-time job search uncomfortable.

## What Changes

- Add a theme control accessible on desktop and mobile, including signed-out pages.
- Follow the system color scheme initially, with explicit Light and Dark choices.
- Persist the preference locally and apply it before the first render.
- Provide consistent dark surfaces, typography, form controls, alerts, tables and statuses across existing routes.

## Capabilities

### New Capabilities
- `theme-preferences`: browser-local appearance preference and application-wide dark styling.

## Impact

Frontend only. No database migrations, API changes, data transfers or additional runtime dependencies.
