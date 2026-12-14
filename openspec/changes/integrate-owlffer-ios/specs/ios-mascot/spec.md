## ADDED Requirements

### Requirement: Welcome and first application

The iOS app SHALL greet users at sign-in and show the calm mascot only on a successfully loaded empty tracker.

#### Scenario: Distinguish the first application from filtered or failed loads

- **WHEN** the tracker loads, fails, or filters a populated list to zero rows
- **THEN** the calm first-application illustration is absent

#### Scenario: New account

- **WHEN** a user signs in and the tracker successfully loads no applications
- **THEN** the welcome illustration gives way to the calm illustration beside the add action

### Requirement: Confirmed progress

The iOS tracker SHALL acknowledge a confirmed creation with a wink unless rejected or unknown, and show discovery or celebration once on a confirmed edit into interview or offer.

#### Scenario: Confirm a change

- **WHEN** an application moves from applied to interview and then to offer through successful edits
- **THEN** each transition emits its own dismissible message and only the offer can trigger a success haptic with Reduce Motion off

#### Scenario: Avoid replay

- **WHEN** a save fails, a status remains unchanged, the list refreshes, or a user rejects or undoes a rejection
- **THEN** no milestone feedback is issued
