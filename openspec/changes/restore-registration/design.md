## Context

The Supabase Auth UI package installs React 18 beneath the app's React 19. Rendering its hooks with a different React dispatcher crashes production registration.

## Goals / Non-Goals

Restore the current email, password and OAuth choices. Keep the existing public route session guard and Supabase flow.

## Decisions

Use Vite dependency deduplication to align React and React DOM without changing package versions. Test the optimized application because a mocked auth component cannot detect multiple React instances. Limit the error boundary to the form so visitors can still sign in or retry.

## Risks / Trade-offs

Auth UI declares an older React dependency. Verify the real form and a simulated submission after dependency upgrades. A persistent render failure can still require a deployment to fix.
