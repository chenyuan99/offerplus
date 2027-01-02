## Purpose
Connect a local assistant with limited permissions and keep each change under the account owner's control.

## ADDED Requirements

### Requirement: Session RPCs
Legacy stdio SHALL forward authenticated eligibility and receipt RPCs without changing session configuration.

#### Scenario: Session RPCs
- **WHEN** a signed-in client checks an untracked employer or reads or records a receipt
- **THEN** the corresponding RPC receives the authenticated owner

### Requirement: Local consent
The website SHALL show the app and signed-in account, offer switch and deny, and default to reads with independent write choices.

#### Scenario: Local consent
- **WHEN** the account changes before approval
- **THEN** the prior consent cannot be applied to the new account

### Requirement: Paired access
Paired stdio SHALL use OS credential storage and expose only granted tools with server checks for ownership, expiry and revocation on every call.

#### Scenario: Paired access
- **WHEN** a grant is revoked or expires across restarts
- **THEN** reads and writes fail without falling back to other credentials

### Requirement: Write approval
Each paired mutation SHALL require owner approval of the exact request and preserve its result on identical retries.

#### Scenario: Write approval
- **WHEN** a queued request is repeated, changed, denied or expired
- **THEN** no extra write occurs and a changed payload is rejected
