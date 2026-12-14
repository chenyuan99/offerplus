## Context

The public and protected route guards, callback and profile all wait for different Supabase operations. Each already owns a pending state.

## Goals / Non-Goals

Explain the current step immediately, including when motion is reduced. Keep session validation, navigation and profile uploads unchanged.

## Decisions

Use the shared loader in the four existing loading branches. The public guard greets visitors. Session verification and callback processing use the waiting pose, and the initial profile request uses the curious pose. The shared loader handles the delay and coordinates playback across consecutive checks.

## Risks / Trade-offs

A quick check may show only text. Completing the request always takes precedence over showing the owl. Test delayed responses and settlement with simulated sessions and a controlled clock.
