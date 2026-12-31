## ADDED Requirements

### Requirement: Application list

The dashboard SHALL expose Edit for each role on phones and count pending applications separately from offers received.

#### Scenario: Application list

- **WHEN** each of Applied, Offer, Accepted and Rejected occurs once
- **THEN** Applied counts one, Offers counts two and Rejected counts one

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

### Requirement: Dashboard controls

The dashboard SHALL place Import from Simplify beside Add application and confirmed outcomes after the application list, keeping search and counted status filters without Stats, duplicate Saved jobs, Reapply or manual Refresh controls.

#### Scenario: Review tracked applications

- **WHEN** the current list has applications
- **THEN** the header groups the two capture actions, search and status filters precede the rows and confirmed outcomes open below the list and pagination

#### Scenario: Return after changes

- **WHEN** the dashboard regains focus
- **THEN** the list reloads automatically and a failed read still offers Retry

#### Scenario: Navigate to related pages

- **WHEN** a user needs saved jobs or cooldowns
- **THEN** the main navigation offers Saved Jobs and Reapply and application-specific cooldown links remain available

### Requirement: Status counts

The dashboard SHALL count each searched application once in its current or archived list before status filtering and pagination, grouping accepted and offer under Offers.

#### Scenario: Count across pages

- **WHEN** a search matches roles across multiple pages and one status is selected
- **THEN** All equals the sum of Applied, In progress, OA, VO, Interview, Offers and Rejected across all matching pages

#### Scenario: Archive

- **WHEN** the archive is selected
- **THEN** only matching archived roles contribute to the counts and rows

### Requirement: Status navigation

The dashboard SHALL synchronize the selected status with the URL on desktop and in the native phone select, preserve other parameters and let users clear both filters from empty results.

#### Scenario: Shared status links

- **WHEN** someone opens an offer or accepted status link, or moves through browser history
- **THEN** the controls and results follow the URL, both links select Offers and the page is valid

#### Scenario: Combined filters

- **WHEN** someone searches and filters in either order from a later page
- **THEN** results start on page one and clearing an empty combination restores the full list in the same view
