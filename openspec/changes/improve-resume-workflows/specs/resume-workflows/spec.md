## ADDED Requirements

### Requirement: Skill matching
Resume matching SHALL preserve technical phrases, distinguish labeled qualifications and ignore unrelated hiring boilerplate.

#### Scenario: Skill matching
- **WHEN** a posting lists Spring Boot and adds benefits copy
- **THEN** the match retains one Spring Boot term and the same coverage across clients

### Requirement: Local import
ResumeGPT SHALL preview a local document and replace the draft only after approval.

#### Scenario: Local import
- **WHEN** a user cancels an import or edits during parsing
- **THEN** the existing draft, job and profile are preserved

### Requirement: Job selection
ResumeGPT SHALL open owner-scoped opportunities by ID and let users retain, save or discard edits before switching.

#### Scenario: Job selection
- **WHEN** a user selects a different role and returns using browser history
- **THEN** restore the correct job and retained draft without transferring other roles or accounts

#### Scenario: Retain a saved version by identity
- **WHEN** a user selects version B in an application linked to A, edits only the description, keeps edits while switching jobs and goes Back
- **THEN** restore B by ID with its matching text, any native RenderCV source and the edited description, even if A and B have identical text
- **AND** leave the application link and confirmed submission unchanged

#### Scenario: Navigate between independent drafts
- **WHEN** a user navigates Back and Forward between applications and saved jobs
- **THEN** restore each workspace’s own selection even without text edits, and clear retained drafts on account change

#### Scenario: Cancel or discard
- **WHEN** the user closes the switch prompt
- **THEN** keep the current workspace and edits in place
- **WHEN** the user discards edits and switches, then returns
- **THEN** show the saved description and saved version

### Requirement: Version review
ResumeGPT SHALL compare owned versions and drafts, distinguish submission and link usage and restore copies without updating saved records.

#### Scenario: Version review
- **WHEN** a user reviews a confirmed version against a draft
- **THEN** show changes and request confirmation before replacing edits

### Requirement: Editable background
JobGPT SHALL prefer explicit, confirmed, draft and profile sources in that order and send edited background only once after consent.

#### Scenario: Editable background
- **WHEN** a user excludes or changes the suggested background
- **THEN** require new consent and do not send excluded or superseded text
