# Spec Delta

## Purpose
Enable users to bring supported Simplify CSV application history into their own OffersPlus dashboard safely.

## ADDED Requirements

### Requirement: Validate supported CSV exports
The system SHALL parse quoted CSV, BOM and CRLF, map documented headers and statuses, and reject files over 2 MiB, over 2,000 rows, missing required columns, malformed rows, invalid dates, unsafe links and unknown statuses before writes.

#### Scenario: Valid sample export
- **WHEN** the user selects a supported CSV including quoted commas and multiline notes
- **THEN** mapped applications appear in a preview without database writes

#### Scenario: Invalid row
- **WHEN** any row has an invalid date, status or link
- **THEN** the preview identifies its record number and field and import is disabled

### Requirement: Confirm import from dashboard
The dashboard SHALL support preview, cancellation, guarded confirmation, counts and refresh on success, and retry with visible errors on failure.

#### Scenario: Confirm or cancel
- **WHEN** the user cancels a preview
- **THEN** no records are written

#### Scenario: Import failure
- **WHEN** the insert fails
- **THEN** an error is shown and the preview is retained for retry

### Requirement: Preserve ownership and existing applications
The system SHALL assign all imported records to the authenticated user, ignore CSV ownership fields, recheck the session before writing, and skip duplicates within the CSV and the current user's existing records without updating them.

#### Scenario: Duplicate retry
- **WHEN** a user imports the same job URL again
- **THEN** the existing application is preserved and the duplicate is counted as skipped

#### Scenario: Account changes
- **WHEN** the authenticated user changes during an import
- **THEN** the write is rejected
