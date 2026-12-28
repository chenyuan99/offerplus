## Purpose

Keep new iOS applications private to the account that opened the form.

## ADDED Requirements

### Requirement: Owned submission
The iOS tracker SHALL submit an application with the authenticated owner's UUID, status, selected date and notes.

#### Scenario: Applied with notes
- **WHEN** a signed-in user adds an Applied role with a date and notes
- **THEN** one row with those values belongs to that user on reload

### Requirement: Account continuity
The iOS tracker SHALL submit and acknowledge a new application only for the account that opened the form.

#### Scenario: Session unavailable or changed
- **WHEN** the session is missing, cannot refresh or belongs to another account before submission
- **THEN** the tracker sends no insert

#### Scenario: Stale result
- **WHEN** the account changes during submission or the returned row has a different owner
- **THEN** the tracker does not display the row or confirm success

#### Scenario: Rejected request
- **WHEN** a request fails before creating a row
- **THEN** the tracker allows a manual retry without claiming success or automatically resubmitting
