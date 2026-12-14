## ADDED Requirements

### Requirement: Search results

Company, job and H-1B searches SHALL pair empty results with a searching pose and withhold the empty message on loading or failure.

#### Scenario: Empty query results

- **WHEN** a search returns no matches
- **THEN** the searching pose accompanies the written result

#### Scenario: Search unavailable

- **WHEN** the result is pending or failed
- **THEN** the empty message stays hidden

### Requirement: Account feedback

Login and registration SHALL greet visitors and show mail on the email instructions screen and after a successful login link request.

#### Scenario: Login link

- **WHEN** login requests a link
- **THEN** the greeting changes to mail only after success and resets when the address changes

#### Scenario: Registration and instructions

- **WHEN** the registration or email instructions page opens
- **THEN** hello or mail accompanies the existing heading

### Requirement: Cooldown guidance

The cooldown panel SHALL show at most one pose, prioritizing active or unknown expiry over expired records and withholding feedback on errors.

#### Scenario: Ongoing restriction

- **WHEN** any current restriction has an unknown or future end date
- **THEN** waiting accompanies the panel even with expired records present

#### Scenario: Recorded end reached

- **WHEN** a recorded cooldown expires and no current restriction remains
- **THEN** discovery accompanies a reminder to verify employer policy

#### Scenario: No current or expired restriction

- **WHEN** only scheduled or cleared records exist or the request fails
- **THEN** neither pose appears

### Requirement: Saved jobs

Saved jobs SHALL show the calm pose only for a successfully loaded empty list.

#### Scenario: First save

- **WHEN** the saved list loads empty
- **THEN** the calm pose accompanies instructions to save a listing in Chrome

#### Scenario: Refresh failure

- **WHEN** a later refresh fails
- **THEN** the old empty prompt is hidden and the failure is shown

### Requirement: Connection feedback

The Chrome popup SHALL wink only after an explicit connection succeeds and a fresh capture confirms the session.

#### Scenario: Authorize the extension

- **WHEN** the popup initiates a connection and the next capture reports a connected session
- **THEN** the popup displays one wink with a text confirmation
- **AND** opening a previously connected session or denying consent does not play a wink
