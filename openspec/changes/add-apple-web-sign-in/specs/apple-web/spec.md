## ADDED Requirements

### Requirement: Provider availability
Both web entry screens SHALL offer Apple first only when rollout and Supabase Apple availability are enabled.

#### Scenario: Disabled or unavailable
- **WHEN** either gate is closed
- **THEN** existing methods remain usable without Apple

### Requirement: Attempt recovery
Each screen SHALL start one Apple attempt, restore focus silently on cancellation and announce a single recoverable error on failure or timeout.

#### Scenario: Repeated activation
- **WHEN** Apple is activated twice then cancelled
- **THEN** only Apple showed progress and focus returns without an alert

### Requirement: Account continuity
Web sign-in SHALL use the Supabase Apple identity and account ID, display saved names or email, explain private relay and report linked methods from identities.

#### Scenario: Returning user
- **WHEN** the provider omits the name for an existing relay identity
- **THEN** the same private application is visible and no replacement email is required

### Requirement: Tracker isolation
Protected views SHALL discard state on account change and offer original-method guidance and sign-out only after a successful empty tracker read, with retry on failure.

#### Scenario: Different owner
- **WHEN** a distinct account signs in using the same contact address
- **THEN** the previous tracker is absent even if its request completes late

### Requirement: Callback integrity
Apple callbacks SHALL consume one current tab-bound attempt and return through validated JobGPT or referral routes with dashboard fallback.

#### Scenario: Invalid return
- **WHEN** a fragment or arbitrary destination is supplied
- **THEN** onboarding opens the dashboard and no callback can be reused

### Requirement: Accessible entry
Apple controls SHALL provide keyboard activation, visible focus and readable matching provider targets in both themes at 200% zoom.

#### Scenario: Narrow screen
- **WHEN** a phone user tabs through the form at double zoom
- **THEN** the full button label fits and is accessible by name

### Requirement: Shared attempt
Each entry screen SHALL accept one active provider or email submission, keep focus and progress on its control, and release all choices on recovery.

#### Scenario: During an authorization or email request
- **WHEN** another method or the same method is activated by pointer, keyboard or form submission
- **THEN** only one request starts until recovery and one new attempt can start afterwards

### Requirement: Stale completion
Late or mismatched completions SHALL neither replace the current identity nor consume a newer attempt.

#### Scenario: After a retry
- **WHEN** an older authorization response or callback arrives
- **THEN** the current attempt and its return are preserved

### Requirement: Empty account
The unfiltered empty tracker SHALL show only verified current session details, omit unknown methods, and hide account guidance on pending or failed reads.

#### Scenario: Returning to a different account
- **WHEN** a successful empty read follows an account change
- **THEN** only the current email and known sign-in method appear alongside sign-out and original-method guidance

### Requirement: Current mail return

Only a verified, unexpired email sign-in or confirmation for the latest browser attempt SHALL publish a session, once, including in a new tab.

#### Scenario: Single use across tabs
- **WHEN** two tabs open the same current link
- **THEN** one tab can complete the exchange and a replay cannot start another

#### Scenario: Delayed delivery or verification
- **WHEN** another attempt, account or sign-out intervenes before the document, exchange or verification completes
- **THEN** no stale session is written or broadcast and no foreign tracker is requested

#### Scenario: Ambiguous or unsupported link
- **WHEN** a link contains a fragment, duplicate parameters, the wrong purpose or no matching request
- **THEN** the user can start again without replacing the current session

### Requirement: Isolated password recovery

Only a current verified recovery link SHALL allow an explicit password update for its verified owner without publishing a shared session.

#### Scenario: Confirm and submit
- **WHEN** the two new passwords match and the user submits twice while waiting
- **THEN** one update is sent, a recoverable error permits retry and success offers fresh sign-in

#### Scenario: Invalidated form
- **WHEN** recovery expires, is cancelled or another sign-in starts
- **THEN** the form closes and a stale or ordinary session cannot update a password
