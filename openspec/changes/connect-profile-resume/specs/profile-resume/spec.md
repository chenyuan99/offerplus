## ADDED Requirements

### Requirement: Shared profile resume editing
The system SHALL allow an authenticated user to read and explicitly save their own canonical profile resume text from Profile settings.

#### Scenario: Save the source resume
- **WHEN** a user edits their profile resume and saves it
- **THEN** the text is persisted to that user's profile with its update timestamp
- **AND** a subsequent ResumeGPT session loads that text by default

#### Scenario: Save a first resume without an existing profile
- **WHEN** an authenticated user without a profile row explicitly saves a resume
- **THEN** an owner-scoped profile row is created with the resume text
- **AND** subsequent saves update only the canonical resume fields

### Requirement: Explicit local import
The system SHALL allow plain text, Markdown and DOCX resume files to be imported locally into an editable profile draft without automatically saving or sending the file to an external service.

#### Scenario: Review imported text
- **WHEN** a user imports a supported local file within the text limit
- **THEN** the editor shows the imported text for review
- **AND** the profile remains unchanged until the user saves

### Requirement: Resume workspace connection
The system SHALL link ResumeGPT to profile resume settings and allow an explicit save of the workspace draft as the canonical profile resume without modifying saved resume versions.

#### Scenario: Promote a tailored draft
- **WHEN** a user explicitly saves their working text as the profile resume
- **THEN** the canonical profile resume is updated
- **AND** existing saved versions remain unchanged
