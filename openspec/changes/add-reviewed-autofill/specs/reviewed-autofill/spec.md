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

### Requirement: Field results

The panel SHALL identify changed, skipped and unresolved fields after each attempt without adding entries or clearing prior answers.

#### Scenario: Repeated experience

- **WHEN** a validation error occurs and the applicant tries again
- **THEN** the affected field is flagged and existing work stays in its original rows
