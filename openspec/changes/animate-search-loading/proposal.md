## Why

Job and company pages show generic spinners, internships lack a loading label, and the H-1B explorer uses plain text. A consistent searching pose can accompany each long request.

## What Changes

- Pair the shared delayed loader with a label that names the requested data.
- Keep the H-1B search controls in place while the results area loads.
- Clarify the discovery requirement so pending feedback stays distinct from an empty result.

## Capabilities

### New Capabilities

- `search-loading` covers delayed search feedback and its transition to results.

### Modified Capabilities

- Clarify the pending state in the existing `integrate-owlffer-discovery` change.

## Impact

The web views use the loader from `add-owlffer-loader`. Queries, debounce timing and exports remain unchanged.
