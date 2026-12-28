## Purpose

Let an applicant review reusable answers for a single active job application in Chrome.

## ADDED Requirements

### Requirement: Local review

The side panel SHALL present editable, individually excludable proposals with their profile sources and job destination only on request.

#### Scenario: Local import

- **WHEN** the applicant requests review on a supported job and selects a profile
- **THEN** the panel shows matching profile values without sending them to a server or writing into the form

### Requirement: Bound approval

The extension SHALL require fresh approval after a change of active tab, document, job, form, reviewed answer, grant or account.

#### Scenario: Stale review

- **WHEN** a field rerenders, the page changes or grant verification fails before filling
- **THEN** the stale attempt writes nothing and the applicant can review again

### Requirement: Limited writes

The extension SHALL write only explicitly approved, unambiguous application fields with separate permission for each existing answer replaced.

#### Scenario: Manual boundaries

- **WHEN** a form mixes basic contact, links, education and employment with sensitive questions, credentials, uploads and attestations
- **THEN** only selected supported fields change and signing in, creating an account, navigation, submission and tracking stay manual

### Requirement: Repeated record identity

The panel SHALL withhold ambiguous employment and education rows when existing answers do not identify a unique matching profile record.

#### Scenario: Employer and school order differs
- **WHEN** the first row names the second employer or school or contains only a degree from a different row
- **THEN** the panel leaves ambiguous blanks and displaced entries for manual review and preserves safe retries for matching records

#### Scenario: Unverifiable employment or education control

- **WHEN** an indexed employer, title, school or degree is locked, protected or unsupported
- **THEN** the adapter retains only the unverified row identity for matching without reading its answer, leaves that row and potentially displaced empty peers manual on every attempt, and permits retries on independently verified rows
- **AND** locking a reviewed control invalidates approval

### Requirement: Protected ancestors

The adapter SHALL exclude ordinary inputs inside protected sections at every nesting level and recheck that context before writing.

#### Scenario: Nested signature
- **WHEN** a first name field sits inside a neutral section under an attestation legend or disclosure heading
- **THEN** it receives no proposal, unrelated contact fields remain available and later changes to the protected context invalidate review

### Requirement: Safe field location

The panel SHALL scroll only to the original unchanged control in the verified job and document without writing or triggering an action.

#### Scenario: Replaced result
- **WHEN** a result control is replaced after a successful fill
- **THEN** Show on page refuses the replacement and requires fresh review

### Requirement: Actionable review

The panel SHALL announce grouped outcomes with errors first and support keyboard dismissal back to the review button.

#### Scenario: Results navigation
- **WHEN** the applicant checks results and presses Escape
- **THEN** counts distinguish validation, manual, changed and skipped answers and focus returns to Review autofill

### Requirement: Field results

The panel SHALL identify changed, skipped and unresolved fields after each attempt without adding entries or clearing prior answers.

#### Scenario: Repeated experience

- **WHEN** a validation error occurs and the applicant tries again
- **THEN** the affected field is flagged and existing work stays in its original rows
