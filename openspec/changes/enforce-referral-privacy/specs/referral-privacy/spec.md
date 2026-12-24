## ADDED Requirements

### Requirement: Clean checkout

The public build SHALL use only synthetic referral fixtures and require no private checkout or credentials.

#### Scenario: G1 Clean checkout

- **WHEN** a contributor builds a clean public checkout
- **THEN** the importer tests pass and no imported data is written into Git

### Requirement: Staged files

The publication guard SHALL reject staged referral exports and private markers without printing their contents.

#### Scenario: G2 Staged files

- **WHEN** a contributor force-adds a referral export or pastes a private note into code
- **THEN** the staged check fails with a redacted result

### Requirement: Outgoing history

The publication guard SHALL check every outgoing commit, path, blob and annotated tag before transfer.

#### Scenario: G3 Outgoing history

- **WHEN** an earlier commit contains a marker deleted at the branch tip
- **THEN** the local push fails and the destination receives no new objects

### Requirement: Private matching

The private check SHALL compare normalized and URL-encoded values against an external reference set and reject missing or invalid inputs.

#### Scenario: G4 Private matching

- **WHEN** the reference list is missing, inside the repository or matches normalized content
- **THEN** the private check fails without publishing reference data

### Requirement: Repository audit

The audit SHALL inspect reachable history across local refs and report incomplete coverage as a failure.

#### Scenario: G5 Repository audit

- **WHEN** a private marker remains only on a secondary branch or tag
- **THEN** the history audit fails even when the current branch is clean

### Requirement: Artifacts

The artifact check SHALL flag private markers in exported build output and diagnostics and reject unreadable targets.

#### Scenario: G6 Artifacts

- **WHEN** a private marker appears in a source map, log or exported report
- **THEN** the check blocks release without logging the match

### Requirement: Local preview

The importer SHALL preview selected Markdown locally without following embedded links and clear the preview on cancel or identity change.

#### Scenario: P1 Local preview

- **WHEN** a user previews Markdown with an image and cancels
- **THEN** no referral data leaves the device

### Requirement: Selective save

The importer SHALL persist only selected fields for the current owner and avoid duplicate rows on retry.

#### Scenario: P2 Selective save

- **WHEN** a write succeeds but its acknowledgement is lost
- **THEN** retrying the confirmed selection leaves one copy and no skipped content

### Requirement: Read isolation

Only the owner SHALL see stored contacts and requests, including search results and counts.

#### Scenario: P3 Read isolation

- **WHEN** two accounts have contacts for the same employer
- **THEN** neither account can read the other records and anonymous access is denied

### Requirement: Write isolation

The database SHALL reject forged owners and cross-account links and prevent unauthorized writes.

#### Scenario: P4 Write isolation

- **WHEN** a different account tries to change a record or attach a private contact or application
- **THEN** the original rows remain unchanged and no cross-owner relationship exists

### Requirement: Session and deletion

The manager SHALL clear session data on exit and remove only the confirmed contact and its linked requests.

#### Scenario: P5 Session and deletion

- **WHEN** the owner cancels and then confirms deletion
- **THEN** cancel preserves records and confirmation preserves the other account and source files

### Requirement: External access

Referral data SHALL stay out of extension, MCP, AI and automatic messaging flows.

#### Scenario: P6 External access

- **WHEN** the user opens a contact or copies a draft
- **THEN** no message, lookup or referral payload goes to external tools

### Requirement: Reviewed iOS icons

Public CI SHALL accept only the reviewed bytes at each pinned iOS icon path with mode 100644 and reject unreviewed binaries throughout the proposed history.

#### Scenario: Reviewed artwork

- **WHEN** the proposed commits introduce the reviewed Owl’ffer source and its 13 exact PNG exports
- **THEN** the public check accepts the icons and still scans the remaining objects
- **AND** the private staging, push and history checks still require separate review of binary data

#### Scenario: Unexpected content or path

- **WHEN** a commit changes the bytes or mode, copies an icon to another path, or adds an unreviewed binary
- **THEN** public CI blocks the range even if another commit restores the expected files
