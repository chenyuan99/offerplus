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

### Requirement: Consented workspace return

The panel SHALL accept a summary only from the paired ResumeGPT tab after explicit consent and a fresh grant, owner and opportunity check.

#### Scenario: Wrong account or stale return
- **WHEN** the account, original posting, workspace or request changes while pairing
- **THEN** no private summary appears and the user can retry

### Requirement: Mounted workspace

The panel SHALL open preview, version choice and tailoring in the same mounted workspace without discarding draft text, RenderCV source or the exact version identity.

#### Scenario: Identical saved text
- **WHEN** a user switches between differently named versions with identical text and previews the second one
- **THEN** the panel identifies the second version and the editor retains the current description and source

### Requirement: Supported qualifications

The panel SHALL label keyword coverage and group matched and missing requirements by qualification type with supporting evidence available privately in ResumeGPT.

#### Scenario: Unverified requirements
- **WHEN** a preferred term is absent from the draft and only present in the library
- **THEN** the term remains missing and its source can be reviewed without exposing excerpts to Chrome

### Requirement: Confirmed original

The workspace SHALL confirm only an explicitly chosen owned employer event with verified original bytes independently of version selection, linking and application tracking.

#### Scenario: Same file name
- **WHEN** two dated events have different originals with the same name
- **THEN** the verified event ID and checksum identify the chosen file and the application link remains unchanged

#### Scenario: Failed verification
- **WHEN** confirmation cannot be verified or its response is lost
- **THEN** the original event remains available for recovery without an inferred submission
