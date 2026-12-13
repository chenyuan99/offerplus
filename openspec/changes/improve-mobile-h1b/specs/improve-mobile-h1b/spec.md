## ADDED Requirements

### Requirement: Mobile search

The explorer SHALL show search on the first phone screen and keep its controls within the viewport.

#### Scenario: Mobile search

- **WHEN** a visitor opens the explorer on a narrow screen
- **THEN** the search field precedes statistics and examples

### Requirement: Honest results

The explorer SHALL distinguish loading, failed requests and empty matches while preserving the query on retry.

#### Scenario: Honest results

- **WHEN** the service times out
- **THEN** visitors see a retry action instead of zero matches
