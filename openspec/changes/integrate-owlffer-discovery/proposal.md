## Why

Search, sign-in and saved-job screens need distinct feedback for a successful empty result and an unavailable request. Cooldown history can include several employers with different restrictions.

## What Changes

- Add local Owl’ffer illustrations to authentication and search.
- Show a single cooldown cue that prioritizes ongoing restrictions.
- Pair an empty Chrome saved list with the existing next step.
- Acknowledge a newly confirmed extension connection with the wink pose.

## Capabilities

### New Capabilities
- `discovery-feedback` — visible feedback for search, sign-in, cooldowns and saved jobs.

### Modified Capabilities
None.

## Impact

Uses the shared React renderer and existing request results. Authentication, navigation, data storage and extension permissions are unchanged.
