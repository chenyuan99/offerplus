## ADDED Requirements

### Requirement: Reapply page

Signed-in users SHALL manage employer cooldowns on a Reapply page reached from the main navigation and the dashboard.

#### Scenario: Open the page

- **WHEN** a signed-in user opens Reapply
- **THEN** recorded cooldowns are listed and the form stays closed until requested

#### Scenario: Records unavailable

- **WHEN** cooldowns fail to load
- **THEN** the page shows the failure, offers a retry and withholds the form

### Requirement: Application tags

The dashboard SHALL tag applications whose employer name matches a current cooldown and report when cooldowns could not be loaded.

#### Scenario: Known date

- **WHEN** an application's employer has a cooldown with a future eligible date
- **THEN** its row shows the date and links to that cooldown

#### Scenario: Unknown date

- **WHEN** the matching cooldown has no eligible date
- **THEN** the row says the reapply date is unknown

#### Scenario: Ended restriction

- **WHEN** the matching cooldown is cleared or its eligible date is reached
- **THEN** the row has no tag

### Requirement: Set cooldown

A rejected application without a current cooldown SHALL link to the Reapply page with its employer filled in, opening an existing record for editing.

#### Scenario: First record

- **WHEN** the user follows the link and the employer has no record
- **THEN** the form opens with the employer filled in and saves nothing until submitted

#### Scenario: Existing record

- **WHEN** the employer already has a cleared or expired record
- **THEN** the form opens with that record's details
