## ADDED Requirements

### Requirement: Opportunity context
Each application and saved job SHALL open an owner-scoped ResumeGPT workspace with an explicitly saved job description.

#### Scenario: Reopen a job
- **WHEN** a user reopens an opportunity after saving text
- **THEN** the saved text is restored only for its owner

### Requirement: Version advice
ResumeGPT SHALL recommend the most textually similar saved version locally without replacing the draft.

#### Scenario: Choose a version
- **WHEN** a job description and matching saved versions exist
- **THEN** show a recommendation and let the user choose

### Requirement: JobGPT handoff
JobGPT SHALL accept the selected opportunity and saved version by ID and require consent before sending their text.

#### Scenario: Review a selected version
- **WHEN** the candidate continues to JobGPT
- **THEN** load only the owned records and wait for consent

### Requirement: Dashboard JobGPT
Each dashboard application SHALL open JobGPT by application ID without requiring a saved resume or job description.

#### Scenario: Start from an application without a resume
- **WHEN** a candidate opens JobGPT from a dashboard row
- **THEN** JobGPT shows the selected role and employer, accepts typed background and waits for consent before generation

#### Scenario: Start from an application with a linked resume
- **WHEN** the candidate opens JobGPT directly from the row
- **THEN** the existing opportunity selection applies and the separate submitted resume action still opens that exact version

### Requirement: Confirmed submission
The dashboard SHALL show the confirmed resume text for an application independently of draft links.

#### Scenario: Change drafts
- **WHEN** a different draft is linked after confirmation
- **THEN** the confirmed version stays available in the tracker
