## ADDED Requirements

### Requirement: Popup acknowledgement

The Chrome popup SHALL show the saved expression only after a confirmed save of the current listing and retain its text confirmation.

#### Scenario: Fresh save

- **WHEN** the user saves a listing and receives its identifier
- **THEN** the popup shows Saved and plays the saved expression once subject to reduced motion

#### Scenario: History and errors

- **WHEN** a previous save is found in history, a save fails or the listing changes
- **THEN** no new success expression plays

### Requirement: Widget prompts

The widget SHALL show a static sign-in or empty prompt, giving sign-out precedence over cached records and preserving populated lists.

#### Scenario: Signed out

- **WHEN** a widget receives cached records for a signed-out account
- **THEN** only the sign-in prompt is shown

#### Scenario: Signed in

- **WHEN** the widget has a signed-in account
- **THEN** the empty prompt appears only without active records and populated lists keep their existing space
