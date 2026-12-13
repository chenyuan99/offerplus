## ADDED Requirements

### Requirement: Application list

The dashboard SHALL expose Edit for each role on phones and count pending applications separately from offers received.

#### Scenario: Application list

- **WHEN** each of Applied, Offer, Accepted and Rejected occurs once
- **THEN** one role is active and two offers were received

### Requirement: Application capture

The web form SHALL save the chosen application date and optional job and company URLs.

#### Scenario: Application capture

- **WHEN** an older posting is logged
- **THEN** its selected date, stage and links are retained
