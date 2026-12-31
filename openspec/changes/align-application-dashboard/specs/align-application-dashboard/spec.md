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

### Requirement: Application details

The dashboard SHALL use a focus-retaining native disclosure button for each application and label draft resume, submitted resume and job description separately.

#### Scenario: Open the intended role

- **WHEN** a user clicks, taps or presses Enter or Space on the details button
- **THEN** its expanded state matches the visible panel, focus stays on the button and only that role is open

#### Scenario: Use an action

- **WHEN** a user follows a posting, practice, referral or workspace link or interacts with submission activity
- **THEN** the action targets the selected role without toggling its panel and Edit and archive Restore remain available when closed

### Requirement: Private submission reads

The dashboard SHALL load resume text and activity only for the expanded application of the verified owner and discard stale results and failures when the selection, submission or account changes.

#### Scenario: Distinct versions

- **WHEN** a confirmed submission differs from the linked draft
- **THEN** the panel identifies each version separately and shows the submitted text and only that application's activity

#### Scenario: Recover from unavailable details

- **WHEN** a detail read fails or a confirmation is missing
- **THEN** the list remains usable, missing data is identified and a failed read can be retried

#### Scenario: Leave during a read

- **WHEN** the user closes the row, filters, changes page or role, signs out or switches account before a read finishes
- **THEN** a late result or error stays discarded even if the user returns to the same role

### Requirement: Original delivery

The dashboard SHALL fetch an original only on explicit request and deliver only the selected, checksum-verified event file while its owner, application and submission remain current.

#### Scenario: Distinguish explicit file choice from version history

- **WHEN** two employer events share a version
- **THEN** a submitted download is offered and fetched only for an explicit `confirmed_file_event` matching the current owner, application, version and event, even if a newer file exists
- **AND** missing, inferred, mismatched or inaccessible choices leave the submitted original unavailable without substitution and each authorized activity file remains separately accessible

#### Scenario: Download either original

- **WHEN** a user requests the submitted original or a particular activity attachment
- **THEN** the event, filename and bytes match that selection and no other file substitutes for an unavailable original

#### Scenario: Leave during a download

- **WHEN** either request finishes after the selection or account becomes inactive
- **THEN** neither a file nor an error is delivered and a fresh request remains possible

### Requirement: Compact application summaries

Each compact summary SHALL show company, role, plain status text with muted Rejected, applied date, submitted resume reference and independent Edit and disclosure controls.

#### Scenario: Scan a page

- **WHEN** ten applications are closed at 1440 × 900
- **THEN** all ten rows and pagination fit below navigation and filters with no status badges

#### Scenario: Small screen or missing reference

- **WHEN** a narrow row has long values or no confirmed submission
- **THEN** the submitted reference wraps or shows its unconfirmed or unavailable state, and Edit and archive Restore work without changing disclosure

#### Scenario: Restore a long role on a phone

- **WHEN** the user restores a role with unbroken company and role names at 320 px
- **THEN** the full confirmation wraps inside the archive header without horizontal scrolling

### Requirement: Application next step

Each summary SHALL show at most one next step for preparation, cooldown or review and none for offers or accepted offers.

#### Scenario: Preparation

- **WHEN** an interview, OA or VO has a matching cooldown or no submitted reference
- **THEN** the application still opens its JobGPT preparation

#### Scenario: Cooldown

- **WHEN** a rejected role has a known employer or a pending application has a current cooldown
- **THEN** Reapply receives the employer and the link shows the current cooldown or offers to set one after rejection

#### Scenario: Review or no action

- **WHEN** no preparation or cooldown applies
- **THEN** Applied and In progress link to ResumeGPT for match review with a matching opportunity reference or job description review without one, while offers and rejections without an employer have no step
