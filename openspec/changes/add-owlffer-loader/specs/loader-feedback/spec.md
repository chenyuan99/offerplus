## ADDED Requirements

### Requirement: Delayed feedback

The web loader SHALL show a readable status immediately, delay its decorative owl for at least 250 ms and cancel pending playback when the request ends.

#### Scenario: Quick response

- **WHEN** a request completes before the delay
- **THEN** its status disappears with no animation or pending timer

#### Scenario: Slow response

- **WHEN** a request outlasts the delay
- **THEN** the local decorative pose appears with its label and respects reduced motion
- **AND** the result replaces it immediately on completion

### Requirement: Consecutive requests

Adjacent web loaders SHALL share one animation and leave an immediately following greeting or empty pose still.

#### Scenario: Authentication handoff

- **WHEN** a visible loader is followed immediately by another loader or passive greeting
- **THEN** the next pose stays still

#### Scenario: Independent request

- **WHEN** a new request begins after 500 ms without a visible loader
- **THEN** its pose can play once again
