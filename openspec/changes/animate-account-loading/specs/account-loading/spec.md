## ADDED Requirements

### Requirement: Public startup

The public route guard SHALL show loading text immediately and a delayed hello pose during session lookup.

#### Scenario: Visitor opens a public route

- **WHEN** the initial session check remains pending for 250 ms
- **THEN** the hello pose accompanies the status until the route resolves

### Requirement: Sign-in status

Protected route checks and sign-in callbacks SHALL show a waiting loader with step-specific text until completion.

#### Scenario: Session verification

- **WHEN** a protected route is checking the session
- **THEN** the user sees a status while protected content stays hidden
- **AND** a signed-out visitor is redirected to login with the original return path

#### Scenario: Callback fails

- **WHEN** the session exchange fails
- **THEN** the authentication error replaces the sign-in status immediately

### Requirement: Profile startup

The profile SHALL show a delayed curious pose with loading text until the initial session resolves.

#### Scenario: Profile becomes available

- **WHEN** a valid session arrives
- **THEN** the profile form immediately replaces the loader
