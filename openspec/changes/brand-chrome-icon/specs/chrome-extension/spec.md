## ADDED Requirements

### Requirement: Extension icons
OfferPlus SHALL package local Owl’ffer PNGs for both the Chrome toolbar and extension identity without changing requested permissions.

#### Scenario: Install or pin OfferPlus
- **WHEN** Chrome loads the offline preview or connected pilot
- **THEN** both icon maps resolve to the same Owl’ffer artwork in sizes 16, 32, 48 and 128 pixels
- **AND** the action opens the panel
