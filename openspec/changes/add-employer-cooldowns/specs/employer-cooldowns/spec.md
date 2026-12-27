## ADDED Requirements

### Requirement: Private employer records

The system SHALL store the employer, start date, optional earliest eligible date, reason or source, and notes in an owner-scoped record independent of applications.

#### Scenario: Record a restriction

- **WHEN** an owner saves a cooldown
- **THEN** other users cannot read or modify it and application history is preserved

### Requirement: Repeatable updates

Saving the same employer for one owner SHALL update a single record across retries and case changes.

#### Scenario: Repeat a save

- **WHEN** a save is retried with different capitalization
- **THEN** the same record ID is returned

### Requirement: Date boundaries

Eligibility SHALL block an active restriction with unknown expiry or a future eligible date and expire it on the eligible UTC date without submitting an application.

#### Scenario: Reach the boundary

- **WHEN** today reaches the recorded earliest eligible date
- **THEN** the record is expired

### Requirement: Employer review

The eligibility check SHALL block automation for a possible employer match until the user verifies the employer.

#### Scenario: Similar legal names

- **WHEN** an employer has a punctuation or legal suffix variant of an uncleared restriction
- **THEN** the agent receives a blocked review result

### Requirement: Cooldown controls

The Reapply page SHALL display cooldown status and allow the user to edit a restriction and confirm before clearing it.

#### Scenario: Cancel clearing

- **WHEN** the user declines the confirmation
- **THEN** the record stays in place

### Requirement: Submission preflight

An automated submission SHALL run only after verifying employer identity and policy and receiving a successful eligibility check that permits submission.

#### Scenario: Unavailable check

- **WHEN** the eligibility check fails or returns an unknown state
- **THEN** the submission action is skipped
