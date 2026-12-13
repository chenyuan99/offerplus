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

### Requirement: Employer logos

The dashboard SHALL use the employer website or name for the logo and show employer initials if the image is unavailable.

#### Scenario: Missing company website

- **WHEN** an application only has an employer name or links to a recruiting platform
- **THEN** the dashboard requests the employer logo by name without sending the job posting URL

#### Scenario: Logo unavailable

- **WHEN** the image fails or no logo token is configured
- **THEN** the row shows employer initials and can display a new logo after an edit
