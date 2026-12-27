## ADDED Requirements

### Requirement: Unanswered applications

The tracker SHALL archive only live, unrestored Applied roles past three calendar months in UTC without prior progress or a recorded outcome.

#### Scenario: Deadline

- **WHEN** a January 15 application has only a submission receipt and personal edits
- **THEN** it stays active through April 15 and enters the archive on April 16

#### Scenario: Earlier progress

- **WHEN** an assessment was recorded or a submission has a confirmed outcome
- **THEN** the role stays outside the archive even if its current status is Applied

### Requirement: Archive access

The dashboard SHALL exclude archived roles from default lists and counts and let owners search and restore them without losing application data.

#### Scenario: Restore

- **WHEN** the owner restores an archived role
- **THEN** it stays in the default list on the next check with its status, notes and history intact
