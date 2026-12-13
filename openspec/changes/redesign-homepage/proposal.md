## Why

The signup button is below the fold on small phones. Visitors cannot see how roles and cooldowns fit together, and the mobile menu leaves keyboard focus behind it.

## What Changes

- The homepage SHALL show a filterable sample tracker and a visible registration action on a 320 by 640 screen.
- The mobile menu SHALL contain keyboard focus, close on Escape and restore focus to the trigger.

## Capabilities

### New Capabilities

- `redesign-homepage` covers redesign homepage.

## Impact

frontend/src/components/Landing.tsx, frontend/src/components/Navbar.tsx
