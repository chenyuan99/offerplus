## ADDED Requirements

### Requirement: Career library
Candidates SHALL review imports, maintain approved achievements and assemble ordered role profiles without changing frozen versions.

#### Scenario: Career library review
- **WHEN** a reviewed portable library or resume is imported
- **THEN** duplicates are detected and edits apply only to future drafts

### Requirement: Evidence review
ResumeGPT SHALL distinguish draft, library and unsupported requirements and allow reviewed additions and undo locally.

#### Scenario: Evidence review review
- **WHEN** a missing term has approved evidence
- **THEN** the user can inspect the source, edit and accept or reject it and rerun matching

### Requirement: Document export
Candidates SHALL preview, reorder and verify DOCX and PDF exports of a saved version before downloading.

#### Scenario: Document export review
- **WHEN** a page limit, contact or text check fails
- **THEN** the version is preserved and the problem is shown

### Requirement: Submission history
Owners SHALL record separate dated recruiter and employer events with frozen context and optional private checksummed files.

#### Scenario: Submission history review
- **WHEN** a later submission or correction occurs
- **THEN** earlier snapshots remain independently accessible for comparison and intentional removal

#### Scenario: Lost history response
- **WHEN** the web form submits twice or retries unchanged after a committed write loses its response
- **THEN** it confirms one event only after verifying the owner, application, action, details, frozen snapshot and downloadable original against the selection

#### Scenario: Changed history retry
- **WHEN** the owner retries with changed details or a different attachment, including new bytes under the same name
- **THEN** the form explains the conflict, preserves the input and original, and creates another event only on explicit request

#### Scenario: Unverified history
- **WHEN** the web form cannot verify the saved event or its file
- **THEN** it keeps the selections available for retry without reporting success

### Requirement: Discovery
Listings and the extension SHALL open an owned opportunity by ID with explicit review before description transfer.

#### Scenario: Discovery review
- **WHEN** the selected job changes or the review is cancelled
- **THEN** no stale description is transferred

### Requirement: Interview preparation
Candidates SHALL review confirmed material or labeled alternatives and consent to specific interview excerpts.

#### Scenario: Interview preparation review
- **WHEN** a linked draft changes
- **THEN** confirmed evidence remains distinct from uncovered requirements

### Requirement: Referral context
Candidates SHALL associate a referral with an owned opportunity and separately record a dated shared version.

#### Scenario: Referral context review
- **WHEN** a contact requests a follow-up
- **THEN** a reviewed draft excludes contact data by default and never sends a message

### Requirement: Application workflow
The dashboard SHALL connect draft choice, tailoring, context, JobGPT tasks and confirmed outcome counts.

#### Scenario: Application workflow review
- **WHEN** a candidate reviews results
- **THEN** counts by version, role profile and referral show sample sizes and no causal claims

### Requirement: Career tools
MCP SHALL scope career review, assembly, preview and verification to the owner and separate saves from archival.

#### Scenario: Career tools review
- **WHEN** a preview is requested
- **THEN** it does not save, archive or apply externally
