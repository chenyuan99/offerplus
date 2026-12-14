## ADDED Requirements

### Requirement: LinkedIn sign-in

Login and registration SHALL support LinkedIn through Supabase OpenID Connect.

#### Scenario: Initiate sign-in
- **WHEN** the enabled LinkedIn option is selected on either page
- **THEN** the app starts linkedin_oidc with the same-origin authentication callback

#### Scenario: Provider unavailable
- **WHEN** OpenID Connect is disabled or its settings cannot be loaded
- **THEN** no LinkedIn action appears and the other methods remain available

#### Scenario: Return to a referral
- **WHEN** sign-in starts from the referral manager
- **THEN** the callback can return to that page without accepting arbitrary redirect URLs
