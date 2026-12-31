## ADDED Requirements

### Requirement: Clean checkout

The public build SHALL use only synthetic referral fixtures and require no private checkout or credentials.

#### Scenario: G1 Clean checkout

- **WHEN** a contributor builds a clean public checkout
- **THEN** the importer tests pass and no imported data is written into Git

### Requirement: Staged files

The publication guard SHALL reject staged referral exports and private markers without printing their contents.

Staged findings are disclosures introduced by the index relative to HEAD, or to the empty tree on an unborn branch. Only the staged paths and content count.

#### Scenario: G2 Staged files

- **WHEN** a contributor force-adds a synthetic referral export or stages a new synthetic marker in code
- **THEN** the staged check fails with a redacted result

#### Scenario: G2a Unrelated edits and removals

- **WHEN** a clean staged edit leaves a synthetic marker unchanged in the same file or removes it without introducing another finding
- **THEN** the check passes even if the marker appears in diff context or a new marker exists only in unstaged changes

#### Scenario: G2b First commit

- **WHEN** the branch has no commits and a staged file contains a synthetic marker
- **THEN** the entire index counts as new and the check fails without revealing the marker

### Requirement: Outgoing history

The publication guard SHALL check every outgoing commit, path, blob and annotated tag before transfer.

Outgoing covers new ref names and the union of all proposed tips’ reachable history, excluding only history verified as already visible at that destination to the same audience before the update. Check each new commit’s metadata and the paths and content it introduces relative to its parents, including merge resolutions. A root uses the empty tree.

#### Scenario: G3 Outgoing history

- **WHEN** one outgoing commit introduces a synthetic marker and a later commit removes it, leaving a clean final diff
- **THEN** the local push fails and the destination receives no new objects

#### Scenario: G3a First branch from a shared base

- **WHEN** a new branch points to a verified shared commit with a synthetic marker or adds only clean changes on top of it
- **THEN** the check passes without rescanning the base or requiring a private audit to exclude it

#### Scenario: G3b Empty destination

- **WHEN** the destination is confirmed empty and a proposed root introduces a synthetic marker removed before the tip
- **THEN** the check covers the full proposed history and blocks transfer

#### Scenario: G3c Inherited content

- **WHEN** an outgoing commit edits a file with an inherited synthetic marker at the same path and leaves the marker unchanged or only removes it
- **THEN** the check passes if the update introduces no other finding

#### Scenario: G3d Multiple refs and forced updates

- **WHEN** one ref advances cleanly and another is force-updated to a divergent branch introducing a synthetic marker
- **THEN** the guard blocks the entire update before transfer

#### Scenario: G3e Merges

- **WHEN** a newly reachable side commit introduces a synthetic marker discarded by the merge, or the merge resolution itself creates one
- **THEN** either introduction blocks transfer even if the final tip is clean

#### Scenario: G3f Ref deletion

- **WHEN** a contributor only deletes a ref
- **THEN** its former history contributes no new file content to check

#### Scenario: G3g New paths and reused content

- **WHEN** a rename or copy exposes a synthetic marker at a new path or introduces a prohibited destination name
- **THEN** the guard blocks the change even when the blob already exists at the destination

#### Scenario: G3h Metadata alone

- **WHEN** a synthetic marker appears only in a new ref name, a commit message, an annotated tag message or an author, committer or tagger identity
- **THEN** the guard blocks transfer with a redacted result even for a new tag on an already shared commit

#### Scenario: G3i Incomplete comparison

- **WHEN** the destination or audience is unknown, baseline evidence is stale or incomplete, a required object is missing or the scanner fails
- **THEN** the guard blocks transfer with a redacted reason and instructions to restore coverage and retry
- **AND** it never substitutes a tip-only check or assumes an empty destination

#### Scenario: G3j Different audience

- **WHEN** a commit containing a synthetic marker is visible only on another remote or to a narrower audience
- **THEN** publishing it to the new audience fails even if the commit is already present locally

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

#### Scenario: G5a Separate historical audit

- **WHEN** a clean change passes the routine guard and an explicit repository audit finds a synthetic marker only in shared history
- **THEN** the audit fails independently and the routine result makes no claim about historical clearance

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
