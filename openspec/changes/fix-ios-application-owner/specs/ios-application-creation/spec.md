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

### Requirement: Safe retry
The Add Application form SHALL allow a failed submission to be retried only after a preflight failure or a confirmed database rejection.

#### Scenario: Permission denial
- **WHEN** the session check fails before submission or PostgreSQL rejects the insert with permission code 42501
- **THEN** the user can retry the draft manually without an automatic insert

#### Scenario: Gateway timeout
- **WHEN** a submitted insert returns an error without evidence of rejection, including a message-only HTTP 504
- **THEN** the draft stays unconfirmed with Add disabled and leaving the form starts read-only verification

#### Scenario: Failure while editing notes
- **WHEN** the user submits with the Notes keyboard open and the result is rejected or unconfirmed
- **THEN** the draft stays open with the recovery guidance visible above the keyboard and available to assistive technology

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

#### Scenario: Malformed timestamp
- **WHEN** a timestamp has trailing characters, out-of-range clock or offset components, or any nonzero fractional digit
- **THEN** the tracker keeps the draft unconfirmed

#### Scenario: Normalized representation
- **WHEN** the database returns the selected day as a date or equivalent midnight UTC instant with optional fractional seconds or a time zone offset and absent optional fields as null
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

### Requirement: Draft recovery
The tracker SHALL retain unconfirmed drafts for the original account during the app session without allowing a repeat submission, and offer sign-in recovery after session preflight failure.

#### Scenario: Close or swipe after a possible write
- **WHEN** the user closes or swipes away an uncertain save
- **THEN** refreshing or switching accounts preserves the details for review only by the original account, even if no matching active row appears

#### Scenario: Expired session
- **WHEN** the session cannot be refreshed before sending
- **THEN** the user can return to sign-in and reopen the draft under the same account for explicit submission

#### Scenario: Slow save and accessibility text
- **WHEN** a save takes time while editing Notes at the largest accessibility text size
- **THEN** progress is visible during submission and the field and recovery guidance remain usable above the keyboard after failure

#### Scenario: Continue editing after uncertainty
- **WHEN** the user enters a second line in Notes after an unconfirmed save with the keyboard open
- **THEN** the active line and insertion point remain visible above the guidance at both default and maximum accessibility sizes, including after scrolling to the bottom

### Requirement: Application date labels
The tracker SHALL display the UTC calendar day of application timestamps and preserve the literal day of date-only values on save and reload.

#### Scenario: Offset crosses midnight
- **WHEN** a December 23 application is returned as 2026-12-22T16:00:00-08:00 on insert and refresh
- **THEN** the list shows December 23 in both Los Angeles and Kiritimati

#### Scenario: Literal calendar date
- **WHEN** the database returns 2026-12-23 without a time
- **THEN** the list shows December 23 regardless of the device time zone
