## ADDED Requirements

### Requirement: Workspace startup

JobGPT and ResumeGPT SHALL show a loading label immediately and the curious owl after 250 ms while opening.

#### Scenario: Resolving access

- **WHEN** the workspace is still checking access after 250 ms
- **THEN** the curious pose accompanies the workspace label
- **AND** both disappear as soon as access resolves

### Requirement: Semantic comparison

An explicitly requested semantic comparison SHALL show a small delayed curious owl with its progress text only while pending.

#### Scenario: Comparing two texts

- **WHEN** a user starts a comparison that takes longer than 250 ms
- **THEN** the button stays disabled and the curious pose appears beside the comparison status
- **AND** completion replaces the status with the result or error

### Requirement: Record loading

Saved jobs and the application editor SHALL pair an immediate label with a delayed waiting owl during the initial fetch and remove both on success or failure.

#### Scenario: Loading a record

- **WHEN** the initial fetch lasts longer than 250 ms
- **THEN** the waiting pose accompanies the label until the data or error arrives

#### Scenario: Returning to saved jobs

- **WHEN** the window regains focus with saved jobs already visible
- **THEN** the list stays available without replaying the initial loader
