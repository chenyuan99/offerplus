## ADDED Requirements

### Requirement: Receipt recording
The system SHALL atomically link and confirm one owned employer event per authorized receipt key and return its date and verified original checksum when available.

#### Scenario: Confirm past history
- **WHEN** an owner confirms a version with a past employer event
- **THEN** the confirmation references that event without adding a second submission

#### Scenario: Retry
- **WHEN** the same authorized request is repeated after another submission
- **THEN** history and the newer pointer remain unchanged

#### Scenario: Denied access
- **WHEN** a different account requests the submission or uses a foreign version
- **THEN** no private data is returned or changed
