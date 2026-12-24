## ADDED Requirements

### Requirement: Owl icon
OfferPlus SHALL use a static Owl’ffer face for browser tabs, installed web apps and both install shortcuts while retaining the app identity and offline launch support.

#### Scenario: Install and launch
- **WHEN** a browser reads the manifest and document icons
- **THEN** the app ID remains / and the tab, shortcut, touch and launcher icons use local Owl’ffer artwork
- **AND** the maskable and touch icons are opaque with the eyes and beak inside the central safe area

#### Scenario: Offline navigation
- **WHEN** an installed client cannot load a private route
- **THEN** the offline page uses the same cached Owl’ffer tab icon
