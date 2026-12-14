## ADDED Requirements

### Requirement: Welcome and empty state

The website SHALL greet visitors and reserve the calm owl for a successfully loaded, empty, unfiltered tracker.

#### Scenario: First visit

- **WHEN** a visitor opens the homepage or the tracker has no applications
- **THEN** the greeting or calm illustration accompanies the existing action

#### Scenario: Filter or loading failure

- **WHEN** a search, filter or fetch failure hides all applications
- **THEN** the tracker omits the calm illustration

### Requirement: Save feedback

The tracker SHALL acknowledge a successful new application with a wink and show a dismissible celebration only on a confirmed edit into offer status.

#### Scenario: Saving a role

- **WHEN** a new application is saved and the user returns to the tracker
- **THEN** a brief confirmation appears unless the application was rejected

#### Scenario: Changing a status

- **WHEN** the editor successfully changes a different status to offer
- **THEN** the dashboard shows one dismissible celebration

#### Scenario: Suppressed celebrations

- **WHEN** an edit fails, an existing offer is edited, the user records a rejection or history is restored
- **THEN** no celebration appears

### Requirement: AI feedback

JobGPT and ResumeGPT SHALL show the curious owl during generation and ResumeGPT SHALL show discovery alongside local match results.

#### Scenario: Generation completes

- **WHEN** generation succeeds or fails
- **THEN** the curious indicator disappears and text communicates the outcome

#### Scenario: Local match

- **WHEN** a user runs a valid local analysis
- **THEN** the discovery illustration appears without initiating generation
