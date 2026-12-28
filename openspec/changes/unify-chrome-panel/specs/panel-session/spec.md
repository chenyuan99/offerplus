## ADDED Requirements

### Requirement: Toolbar access

The toolbar action SHALL open or refresh the side panel for the clicked tab without additional site permissions.

#### Scenario: Toolbar access
- **WHEN** the user clicks the pinned icon on a second site
- **THEN** the open panel reads that listing only after the gesture and offers no access button

#### Scenario: Replaced listing
- **WHEN** the active heading or JobPosting changes in place, or history advances before the page renders
- **THEN** stale details and status disappear within a second, controls pause and the new posting is rechecked without sharing it

#### Scenario: Slow same-document render
- **WHEN** a listing URL changes but the old posting remains visible for several seconds
- **THEN** Check and Save remain unavailable until the new posting renders, even after a toolbar refresh
- **AND** a subsequent posting switch at the same URL requires fresh review

### Requirement: Coherent posting

The extension SHALL reject partial listing transitions and verify the current account bookmark against the reviewed posting before reporting a history match or recording an application.

#### Scenario: Staged navigation
- **WHEN** a destination, requisition, employer or title changes independently
- **THEN** the last coherent listing remains the reference, stale confirmation clears and conflicting actions pause with reload guidance
- **AND** each request and late result is checked against the current listing and session

#### Scenario: Reused URL
- **WHEN** the requisition conflicts with the destination or a history match lacks a unique matching bookmark with the reviewed URL, employer and role
- **THEN** the panel cannot claim a save or record a submission, and private bookmark rows stay in the worker
- **AND** an exact match is acknowledged without another save

### Requirement: Section navigation

The panel SHALL expose keyboard tabs for Job, Résumé and Autofill with visible Job actions disabled until safe.

#### Scenario: Section navigation
- **WHEN** the panel opens on a supported form
- **THEN** Autofill is selected, letter shortcuts work from an outlined section and the Job footer stays visible at narrow widths

#### Scenario: Keyboard and announcements
- **WHEN** the panel opens or reopens
- **THEN** the heading takes focus and native Tab enters the panel on browsers that transfer keyboard focus, with browser focus cycling available on older builds
- **AND** changes preserve surviving controls, move lost focus to the new heading or notice and announce access or errors through one polite region

#### Scenario: Employer field has focus
- **WHEN** the panel opens or reopens with focus still on an employer field
- **THEN** guidance first offers clicking a section, then F6 as needed and Tab to an outlined section, warning against typing without an outline

### Requirement: Pending review

The panel SHALL restore an unfilled draft only after validating the original tab, document, listing, account, grant, form and deadline.

#### Scenario: Pending review
- **WHEN** an applicant returns to a valid draft
- **THEN** edits remain in memory and replacements and filling require new approval

#### Scenario: Changed answer
- **WHEN** a proposed replacement changes after approval
- **THEN** the old approval clears and filling skips the existing value until approved again

### Requirement: Upgrade recovery

The panel SHALL prompt previous installations to reconnect and retain the verified section after connecting.

#### Scenario: Upgrade recovery
- **WHEN** an installation updates from 0.1.0
- **THEN** one reconnect banner disappears after successful consent

#### Scenario: Lost acknowledgement
- **WHEN** the user explicitly retries the same unconfirmed save
- **THEN** the worker verifies the current posting and account, matches the exact bookmark ID, URL, title and employer, and confirms matching state without writing again
- **AND** a missing bookmark or a correction to the exact original posting can be saved while incomplete evidence or a changed context cannot confirm success

#### Scenario: Return after a lost save
- **WHEN** the user leaves the tab after a lost reply and returns to the same job in the same session
- **THEN** the panel preserves the unconfirmed state and reconciles only on explicit retry
- **AND** another account sees no previous uncertainty and receives no replay
