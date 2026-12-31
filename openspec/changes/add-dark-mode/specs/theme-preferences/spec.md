## ADDED Requirements

### Requirement: Theme selection and persistence
The system SHALL expose a theme selector with System, Light and Dark options in the common navigation and persist the selected preference locally.

#### Scenario: Find the theme switch
- **WHEN** a visitor views the bar or a signed-in user opens the account or mobile menu
- **THEN** Light, Dark and System are available in one group with the current preference visibly selected
- **AND** each option has an accessible name and supports pointer and keyboard selection

#### Scenario: Choose dark theme
- **WHEN** a user selects Dark from the navigation
- **THEN** the application resolves to dark immediately
- **AND** a subsequent page load restores the Dark preference

#### Scenario: Choose light theme
- **WHEN** a user selects Light on a dark operating system
- **THEN** the app renders in light mode until the preference changes

### Requirement: System preference and first paint
The system SHALL resolve the stored theme or the operating system color scheme before the application first renders and react to system changes only in System mode.

#### Scenario: First visit
- **WHEN** no valid saved preference exists
- **THEN** the application follows the operating system color scheme

#### Scenario: System color scheme changes
- **WHEN** System is selected and the operating system changes its appearance
- **THEN** the application changes appearance without reloading

#### Scenario: Browser storage unavailable
- **WHEN** local storage is unavailable
- **THEN** the user can still select a theme for the current session

### Requirement: Consistent dark appearance
The system SHALL apply the resolved dark appearance to common navigation, page surfaces, cards, forms, typography, tables, alerts, and statuses while preserving readable foreground and background contrast.

#### Scenario: Navigate in dark mode
- **WHEN** a user navigates between public pages, Dashboard, Profile, ResumeGPT or JobGPT with Dark selected
- **THEN** the common surfaces and controls remain dark and readable
- **AND** the preference persists across routes
