## ADDED Requirements

### Requirement: Local expressions
Both renderers SHALL provide calm, curious, wink, discovery, hello and celebration without remote assets or accessibility announcements.

#### Scenario: Independent display
- **WHEN** a surface displays a named expression
- **THEN** its local artwork occupies the requested size and accompanying text conveys the meaning

### Requirement: Finite playback
Owl’ffer SHALL play at most one 3.2 second pass per appearance and remain still when motion is reduced or disabled.

#### Scenario: Quiet display
- **WHEN** a user enables reduced motion or a widget requests a still
- **THEN** the representative pose is visible without an active animation

#### Scenario: Standard playback
- **WHEN** playback is enabled
- **THEN** movement ends after a single pass and does not restart on a routine redraw
