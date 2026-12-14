## ADDED Requirements

### Requirement: Loading applications

The web and iOS trackers SHALL pair the waiting owl with loading text while fetching applications and remove the loader on success or failure.

#### Scenario: Pending fetch

- **WHEN** the tracker shows its loading screen
- **THEN** the hourglass appears with visible loading text and the empty state stays hidden
- **AND** reduced motion keeps the hourglass still

#### Scenario: Request completes

- **WHEN** the fetch succeeds or fails
- **THEN** the tracker immediately replaces the loader with the list, empty state or error without waiting for playback
