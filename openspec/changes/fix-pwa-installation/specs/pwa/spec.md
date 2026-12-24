# Progressive web app

## Purpose

Let visitors install OfferPlus and launch it safely when disconnected.

## ADDED Requirements

### Requirement: App installation
The app SHALL offer native installation when available, show iOS installation instructions and hide the action in standalone mode or after installation.

#### Scenario: Install from a browser
- **WHEN** a visitor opens the app in an eligible browser
- **THEN** the manifest resolves to usable icons and shortcuts to the dashboard and add application form
- **AND** the install control opens the browser prompt or iOS home screen instructions

#### Scenario: Installed app
- **WHEN** installation completes or the app launches standalone
- **THEN** the install control is hidden

### Requirement: Offline launch
The service worker SHALL cache versioned public build files, serve the homepage or a retry page offline and leave private responses uncached.

#### Scenario: Loss of connectivity after setup
- **WHEN** the first service worker is ready and the connection drops
- **THEN** the public homepage can render and account routes show a retry action
- **AND** API responses remain outside the worker cache

#### Scenario: Release update
- **WHEN** a new build activates
- **THEN** cached public files reflect the new build and unrelated caches remain intact
