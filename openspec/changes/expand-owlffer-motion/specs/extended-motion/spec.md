## ADDED Requirements

### Requirement: Additional expressions

React and SwiftUI SHALL render searching, waiting, mail, encouragement and accepted as local decorative poses with finite playback and a reduced-motion still.

#### Scenario: Render a new expression

- **WHEN** a supported client shows one of the five new moods with motion enabled
- **THEN** it completes at most one 3.2 second cycle and keeps the pose visible
- **AND** ordinary redraws preserve the active appearance

#### Scenario: Suppress motion

- **WHEN** reduced motion is enabled or playback is disabled
- **THEN** a recognizable still is visible without animation or a duplicate accessibility announcement
