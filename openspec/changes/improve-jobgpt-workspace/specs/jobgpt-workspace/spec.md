## ADDED Requirements

### Requirement: Retained mode drafts
JobGPT SHALL keep each mode's prompt and answer in memory while the workspace is open and require new consent after a mode change.

#### Scenario: Return to a mode
- **WHEN** a user generates an answer, switches modes and returns
- **THEN** the prompt and answer are still shown and consent is unchecked

### Requirement: Task-first layout
JobGPT SHALL present writing tasks before resume options and offer task shortcuts with or without a selected job.

#### Scenario: Start without a job
- **WHEN** a user chooses Cover letter without a selected job
- **THEN** the starter prompt asks for the role and company and any text the user wrote is kept

### Requirement: Generation guidance
JobGPT SHALL explain beside the generate button which confirmation is missing without relaxing consent.

#### Scenario: Consent is missing
- **WHEN** consent is unchecked
- **THEN** generation stays disabled and the message says to confirm what is being sent

### Requirement: Answer-first results
JobGPT SHALL show the generated answer with a copy action before collapsed generation details.

#### Scenario: Clipboard unavailable
- **WHEN** copying fails
- **THEN** the user is told to select and copy the answer manually

### Requirement: Selected mode semantics
JobGPT SHALL expose the selected mode to assistive technology.

#### Scenario: Change mode
- **WHEN** a user selects another mode
- **THEN** only that mode is exposed as pressed

### Requirement: Sign-in context
Login SHALL describe JobGPT when it is the requested destination, using fixed text.

#### Scenario: Protected JobGPT link
- **WHEN** a signed-out visitor opens JobGPT
- **THEN** login names JobGPT without rendering the requested URL

### Requirement: Sign-in return
Provider sign-in SHALL return to a requested JobGPT or referral page using a fixed list of destinations, validated identifiers and a short-lived tab-local record.

#### Scenario: Open JobGPT for a job while signed out
- **WHEN** a visitor signs in with LinkedIn, Google or GitHub from that link
- **THEN** the callback opens JobGPT with the same job and resume version identifiers

#### Scenario: Unknown destination
- **WHEN** the requested destination is not on the list
- **THEN** nothing is stored and sign-in opens the dashboard

### Requirement: Compact layout
JobGPT SHALL use the app container without a second frame and keep modes and resume status compact on phones.

#### Scenario: Open on a phone
- **WHEN** JobGPT opens on a 375px-wide screen
- **THEN** the title and the three modes each fit in one row without horizontal scrolling
