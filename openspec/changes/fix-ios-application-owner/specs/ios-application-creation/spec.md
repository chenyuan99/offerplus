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

### Requirement: Required details
The Add Application form SHALL require a nonblank company and job title.

#### Scenario: Blank input
- **WHEN** either field contains only whitespace
- **THEN** Add stays disabled until both fields contain text

### Requirement: Confirmed details
The iOS tracker SHALL confirm a save only when the returned role, company, links, status, application day and notes match the submitted values.

#### Scenario: Conflicting representation
- **WHEN** a successful response changes a submitted value or omits submitted notes
- **THEN** the form keeps the draft, warns that the save is unconfirmed and adds no row from that response

#### Scenario: Normalized representation
- **WHEN** the database returns the selected day as a UTC timestamp and absent optional fields as null
- **THEN** the matching application can be confirmed

### Requirement: Unconfirmed save recovery
The tracker SHALL reload the original account on leaving an unconfirmed save and offer a read-only retry if verification fails.

#### Scenario: Response lost after commit
- **WHEN** the server commits but the response is lost and the form closes
- **THEN** the refreshed tracker displays the persisted active row without another insert or a success notice

#### Scenario: No write
- **WHEN** a conflicting response accompanies no write and an identical old application exists
- **THEN** the tracker displays only the persisted application without inferring success from the match

#### Scenario: Failed or stale verification
- **WHEN** the refresh fails or the account changes during verification
- **THEN** no stale result is published and a failed refresh in the original tracker can be retried without submitting the draft
