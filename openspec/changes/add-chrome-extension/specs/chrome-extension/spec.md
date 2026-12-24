# Chrome extension

## Purpose

Help a signed-in OfferPlus user review a job, save it privately and record a completed submission from Chrome.

## ADDED Requirements

### Requirement: User-initiated capture

The extension SHALL read the active listing only on user invocation and accept record changes only from trusted extension UI.

#### Scenario: Passive browsing
- **WHEN** a user visits or switches listings without invoking the extension
- **THEN** the extension initiates no extraction or remote lookup

#### Scenario: Untrusted request
- **WHEN** a page or content script requests a privileged write
- **THEN** the worker rejects the message without issuing the write

### Requirement: Account authorization

The system SHALL bind extension access to the consenting account and enforce the approved scopes and session lifetime on each operation.

#### Scenario: Connect and suspend
- **WHEN** the user grants access and the service worker restarts within the session
- **THEN** the popup can use the authorized operations without exposing credentials to a page

#### Scenario: Invalid exchange
- **WHEN** a callback has incorrect state or redirect, or an exchange uses a wrong verifier or spent code
- **THEN** the flow fails without establishing an extension session

#### Scenario: Invalid access
- **WHEN** a grant expires, is revoked or lacks the requested scope
- **THEN** the server rejects the request without changing data or returning private records

#### Scenario: Account switch
- **WHEN** the user disconnects and signs in with another account
- **THEN** the previous account's cached results and pending responses are inaccessible

### Requirement: Listing identity

The extension SHALL associate the preview and checks with the currently selected posting and allow correction before saving.

#### Scenario: Supported listing
- **WHEN** a user invokes capture on LinkedIn, Greenhouse, Lever, Workday or a generic JobPosting page
- **THEN** the preview shows the title, employer, source, canonical URL and available job identifier for review

#### Scenario: Ambiguous listing
- **WHEN** required data is missing, conflicting or unavailable
- **THEN** the popup allows manual entry and requires correction before saving

#### Scenario: Navigation during a lookup
- **WHEN** the selected listing changes before a previous lookup finishes
- **THEN** the stale result cannot populate the new preview or cause a write against the wrong listing

### Requirement: Private bookmarks

The system SHALL save one private bookmark per owner and job identity without creating an application.

#### Scenario: Repeated save
- **WHEN** the same user saves a posting twice with different tracking parameters
- **THEN** the web app and extension show one bookmark and the dashboard application count is unchanged

#### Scenario: Cross-account access
- **WHEN** a different user attempts to read, change or convert a bookmark through the API or database
- **THEN** the operation discloses no bookmark data and leaves both accounts unchanged

### Requirement: Confirmed application tracking

The system SHALL record a confirmed external submission exactly once and never submit a form on an employer site.

#### Scenario: Retried conversion
- **WHEN** a user confirms a submission date for an unmatched saved job and two conversion requests arrive
- **THEN** both return the same application ID and one creation event records the extension source
- **AND** the dashboard shows that application with the confirmed date on focus

#### Scenario: Cancellation
- **WHEN** the user dismisses the confirmation
- **THEN** the bookmark remains saved and no application is created

### Requirement: Prior applications

The system SHALL distinguish exact live application matches from possible matches and failed lookups.

#### Scenario: Existing application
- **WHEN** a live record has the same platform, tenant and job ID or matching canonical URL
- **THEN** the user can open that record without creating a duplicate

#### Scenario: Similar role
- **WHEN** only the employer and title match a previous role
- **THEN** the popup prompts review without automatically merging the two roles

### Requirement: Independent job checks

The extension SHALL present cooldowns, historical filings and sponsorship language as independent evidence and identify unavailable checks.

#### Scenario: Verified H-1B alias
- **WHEN** a listing names NVIDIA, Palantir or Palantir Technologies and one approved legal employer matches
- **THEN** the historical count and dates come from that employer alone, keeping Palantir.net separate
- **AND** an exact legal name takes priority over an alias and tied matches require review

#### Scenario: Restricted employer
- **WHEN** the eligibility service reports active, unknown end or review required
- **THEN** the popup displays the restriction or review warning and still allows bookmarking

#### Scenario: Partial outage
- **WHEN** one lookup fails or the employer has no tracked cooldown
- **THEN** the popup distinguishes the failure from an untracked employer, shows other results and makes no claim of eligibility

#### Scenario: Conflicting evidence
- **WHEN** the listing explicitly denies sponsorship and the employer has prior filings
- **THEN** the popup shows the denial separately from the matched employer's historical count and period

#### Scenario: Insufficient evidence
- **WHEN** there is no sponsorship statement and the employer match is ambiguous
- **THEN** the popup marks sponsorship as unknown and requests employer review

### Requirement: Data minimization and recovery

The extension SHALL restrict outbound data to required fields and show success only after server confirmation.

#### Scenario: Capture and check
- **WHEN** a listing contains application fields and formatted job text
- **THEN** capture, lookup and save transmit no form values, raw HTML or full job description

#### Scenario: Lost response
- **WHEN** the connection drops during a write
- **THEN** the popup reports an unconfirmed result and the user can retry without duplicate records
