## ADDED Requirements

### Requirement: Publication boundary
Only explicitly listed, fingerprinted exercises SHALL pass the public build checks.

#### Scenario: Publication boundary check
- **WHEN** a contributor changes an exercise without reviewing its digest
- **THEN** the build fails and the guard omits source text from its diagnostics

### Requirement: Practice discovery
Visitors SHALL be able to search and filter practice exercises without signing in.

#### Scenario: Practice discovery check
- **WHEN** a visitor combines text, topic and difficulty
- **THEN** only matching exercises appear and a clear action resets empty results

### Requirement: Private roadmap
Users SHALL be able to plan and track practice locally without publishing application details.

#### Scenario: Private roadmap check
- **WHEN** a user follows a practice link from the application tracker
- **THEN** only a general track can be passed and the browser stores preferences and completed exercise identifiers locally

### Requirement: Local search
Search SHALL give the same results with or without WebAssembly.

#### Scenario: Local search check
- **WHEN** the accelerated module is unavailable
- **THEN** a local fallback returns matching exercises in the same order

### Requirement: Public pages
Public study pages SHALL provide readable HTML, canonical links and a sitemap entry.

#### Scenario: Public pages check
- **WHEN** a visitor opens a public exercise URL without JavaScript
- **THEN** its question, solution and navigation are readable before the app loads

### Requirement: Mock interview
AI feedback SHALL require sign-in and explicit consent for the current answer.

#### Scenario: Mock interview check
- **WHEN** a visitor drafts or edits an answer
- **THEN** no request is sent until an authenticated user consents and submits the current response
