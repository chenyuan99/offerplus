## ADDED Requirements

### Requirement: Web transitions

The web tracker SHALL show discovery, acceptance or encouragement once for a confirmed status change to interview, accepted or rejected respectively.

#### Scenario: Confirm an edit

- **WHEN** the saved status differs from the original and matches the requested interview, acceptance or rejection
- **THEN** a dismissible message shows the corresponding pose and preserves the offer-only celebration

#### Scenario: Suppress replay

- **WHEN** an edit fails, the row changed concurrently, the status is unchanged or browser history is restored
- **THEN** the dashboard issues no new feedback

### Requirement: iOS transitions

The iOS tracker SHALL show acceptance once on a confirmed edit to accepted, keep encouragement inside the rejection undo bar and reserve success haptics for offers.

#### Scenario: Accepted offer

- **WHEN** the user saves an edit into accepted status
- **THEN** the cap pose accompanies a dismissible acceptance message without a haptic

#### Scenario: Rejection and undo

- **WHEN** an edit or swipe confirms a rejection
- **THEN** the existing Undo action stays available with a quiet illustration and no milestone banner or haptic

#### Scenario: Restore a record

- **WHEN** the user refreshes, saves the same status, undoes a rejection or a write fails
- **THEN** no new animation or haptic plays
