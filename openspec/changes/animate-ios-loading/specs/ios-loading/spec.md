## ADDED Requirements

### Requirement: Delayed waiting pose

The iOS tracker and sign-in form SHALL show loading text immediately, reserve one artwork slot and reveal the waiting pose only after 250 ms of uninterrupted loading.

#### Scenario: Fast or cancelled request

- **WHEN** the user completes sign-in or leaves the loading row before 250 ms
- **THEN** the delayed artwork is cancelled and the result is available immediately

#### Scenario: Longer sign-in or email link verification

- **WHEN** sign-in or email link verification remains pending for 250 ms
- **THEN** the hourglass replaces the greeting while the form stays disabled
- **AND** if the form remains after completion, the greeting returns without replaying

#### Scenario: Tracker waits

- **WHEN** an application fetch lasts at least 250 ms
- **THEN** one hourglass appears above the label, stays still with Reduce Motion and otherwise plays once
- **AND** the loading row disappears as soon as the request succeeds or fails
