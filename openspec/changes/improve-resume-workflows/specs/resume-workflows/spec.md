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
