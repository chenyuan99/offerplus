## ADDED Requirements

### Requirement: Saved jobs
Signed-in candidates SHALL reach Saved Jobs from both menus and old listings links, save an HTTPS role manually and open it by ID without applying.

#### Scenario: Saved jobs flow
- **WHEN** A signed-in candidate follows a previous listing link
- **THEN** They reach Saved Jobs and can save a company, title and link or continue to a matched application.

### Requirement: CLI handoff
A personal API key SHALL save only the selected role for the key owner, reuse the bookmark on retry and leave extension permissions unchanged.

#### Scenario: CLI handoff flow
- **WHEN** A candidate saves a listing from swelist twice
- **THEN** The API returns the same bookmark ID and creates no application.

### Requirement: Usage counts
Saved Jobs SHALL measure opens, successful saves and resume launches without putting personal details or job identifiers in event properties.

#### Scenario: Usage counts flow
- **WHEN** A candidate opens a saved job in ResumeGPT
- **THEN** The event uses a fixed label and a blocked analytics request cannot prevent navigation.
