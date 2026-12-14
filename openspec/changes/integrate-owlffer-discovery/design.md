## Context
Most web searches filter existing rows. The H-1B explorer debounces network requests and handles loading and failures separately. Login stays on its current page after a magic link request.

## Goals / Non-Goals
Pair each illustration with visible text. Keep page controls, authentication and API calls intact. Keep account data out of artwork.

## Decisions
Render search artwork in the existing empty result area and keep its identity stable while typing. Use the same calendar day as the cooldown labels. Place one illustration above the rows, with ongoing restrictions taking priority over expired dates. Only a successful login-link request switches the login greeting to mail. Keep the saved-job empty state tied to the latest successful empty list.

## Risks / Trade-offs
An expired record cannot verify an employer's current policy. Prompt users to check that policy. Omit the illustration when the panel has an error. Use the shared renderer's reduced-motion fallback and retain text independently.
