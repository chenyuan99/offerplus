## Why

Concurrent features append unrelated entries to the same Duvet config. Conflicts can lose a spec registration or misclassify a test when resolving the combined list.

## What Changes

- Generate the ignored Duvet config from active deltas, shared file patterns and optional per-feature inputs.
- Use the same generator locally and in CI before checking registration and strict coverage.

## Capabilities

### New Capabilities

- `traceability-config` covers generation and role selection for the repository's Duvet report.

### Modified Capabilities

None.

## Impact

Contributors run the Python 3.11+ generator before Duvet. No application or database changes.
