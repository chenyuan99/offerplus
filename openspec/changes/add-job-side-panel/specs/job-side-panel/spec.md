## ADDED Requirements

### Requirement: Explicit panel access

The extension SHALL offer an explicitly opened side panel with keyboard-accessible job checks and saving while retaining the toolbar popup.

#### Scenario: Narrow panel
- **WHEN** a keyboard user opens the panel from a reviewed job
- **THEN** the employer, role and available requisition are readable and checks and saving remain reachable without horizontal scrolling

### Requirement: Scoped job review

The panel SHALL suspend stale job actions across tab, document or account changes until the user reviews the active job.

#### Scenario: Similar jobs
- **WHEN** the applicant changes to a similar role with another requisition
- **THEN** the panel performs no passive extraction and requires confirmation of the new context before use

#### Scenario: Late answer
- **WHEN** the account expires or changes during a check
- **THEN** the previous result and pending approval are unavailable

### Requirement: Reviewed destination

The panel SHALL transfer only explicitly reviewed description text to an unambiguous, unchanged opportunity owned by the current grant.

#### Scenario: Review and cancel
- **WHEN** a listing lacks a description or the applicant cancels review
- **THEN** the applicant can enter text locally and cancellation transfers nothing

#### Scenario: Destination changed
- **WHEN** the checked job now resolves to another application or multiple exact applications
- **THEN** no description is replaced
