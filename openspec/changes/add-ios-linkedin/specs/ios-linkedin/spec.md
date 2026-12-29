## Purpose
Enable LinkedIn on iOS while keeping the tracker and extension data scoped to one signed-in account.

## ADDED Requirements

### Requirement: Provider availability
The app SHALL offer LinkedIn only with both iOS rollout and LinkedIn OIDC enabled and start one sign-in at a time.

#### Scenario: Provider availability
- **WHEN** Google, LinkedIn and GitHub are available and LinkedIn is tapped twice
- **THEN** only LinkedIn shows progress and one browser session opens

### Requirement: Pending callback
The app SHALL consume only one exact OAuth code callback for the current system session using explicit provider mapping and PKCE.

#### Scenario: Pending callback
- **WHEN** a wrong URL, expired attempt, duplicate, denied or cancelled callback arrives
- **THEN** no session is established and email links remain separate

### Requirement: Email link upgrades
The app SHALL redeem a pending legacy or current email link once on its original redirect independently of LinkedIn availability.

#### Scenario: Link issued before upgrade
- **WHEN** an upgraded client has the previous email request marker and receives its exact login callback
- **THEN** the email handler consumes the marker once and the server must verify the original PKCE code

#### Scenario: New email request
- **WHEN** the current client requests an email link with LinkedIn on or off
- **THEN** only the dedicated email callback can complete it before expiry and starting another login invalidates it

### Requirement: Sign-in recovery
The app SHALL restore accessible choices after cancellation and announce a retry after failure or timeout.

#### Scenario: Sign-in recovery
- **WHEN** sign-in ends without an account
- **THEN** cancellation returns focus quietly and failures show retry text alongside labeled, wrapping controls of at least 44 points

### Requirement: Account continuity
The app SHALL restore only a supported tab and tracker rows for the authenticated account ID.

#### Scenario: Account continuity
- **WHEN** a returning web identity opens the app or refreshes its session
- **THEN** the same account sees its private record and tab while a different account starts in Applications

### Requirement: Account recovery
The app SHALL show authenticated methods only and distinguish empty tracker sign-out guidance from failed read retry.

#### Scenario: Account recovery
- **WHEN** a fresh unlinked identity has no applications
- **THEN** the tracker identifies the active account and suggests trying the original method while a read failure offers retry

### Requirement: Session isolation
The app SHALL reject stale credentials and isolate widget records and share requests across sign-out and account changes.

#### Scenario: Session isolation
- **WHEN** a previous session completes work after sign-out or switching
- **THEN** its data cannot replace the current session or authorize a new save
