## ADDED Requirements

### Requirement: Private configuration
Public skills SHALL use caller-authorized connections and contain no personal resume data, private system dependencies, fixed deployment identifiers, or credentials.

#### Scenario: Install a public skill
- **WHEN** a user copies or reads a public skill
- **THEN** the skill works from the user's own configured connections and includes only generic instructions and synthetic examples
- **AND** actual resume files and secrets are not part of the public package

### Requirement: Resume provenance
The resume skill SHALL require evidence-backed tailoring and distinguish an exact submitted artifact from an extracted-text snapshot.

#### Scenario: Track a revised resume
- **WHEN** a user revises a resume for a role
- **THEN** the workflow preserves the source and links a new text version to the application
- **AND** the exact sent file and checksum are retained privately when available without confusing the text snapshot with the binary artifact

### Requirement: Verified application records
The tracker and email skills SHALL require verified application identity and evidence before writing, and SHALL distinguish tracking from external submission.

#### Scenario: Ambiguous recruiting email
- **WHEN** a recruiting email could refer to several applications
- **THEN** the workflow requests review rather than guessing
- **AND** an older message does not overwrite a later confirmed outcome

#### Scenario: Record an application
- **WHEN** a user requests an application record
- **THEN** the workflow records a confirmed submission without submitting an external application
- **AND** any separately authorized submission requires a fresh cooldown check
