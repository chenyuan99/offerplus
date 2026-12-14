## ADDED Requirements

### Requirement: Entry points
Company and application actions SHALL open the referral manager with employer context.

#### Scenario: Start from an application
- **WHEN** a job seeker opens referrals for a role
- **THEN** the manager offers that role for a matching contact

### Requirement: Private workspace
The workspace SHALL allow signed-in users to add, find and remove private contacts and create draft requests for matching applications.

#### Scenario: Save and track
- **WHEN** a user adds a contact and selects a role for the same employer
- **THEN** a draft links that contact and role without sending a message

#### Scenario: Change accounts
- **WHEN** the signed-in account changes
- **THEN** the previous directory and input state disappear

### Requirement: Request tracking
Users SHALL be able to change stages, link applications, see follow-ups and conversion counts, and copy a draft without sending it.

#### Scenario: Follow up
- **WHEN** a requested referral is due today
- **THEN** the tracker flags it and allows the user to change the stage or copy a draft
