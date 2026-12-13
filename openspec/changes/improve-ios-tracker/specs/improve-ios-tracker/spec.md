## ADDED Requirements

### Requirement: Tracker actions

The iOS tracker SHALL confirm deletion, support undo after rejection and distinguish empty lists from filtered results.

#### Scenario: Tracker actions

- **WHEN** a user reverses a rejection
- **THEN** the previous stage is restored

### Requirement: Account access

The iOS login screen SHALL support passwordless email and GitHub alongside password and Google.

#### Scenario: Account access

- **WHEN** a returning user chooses a web sign-in method
- **THEN** authentication uses the configured Supabase account
