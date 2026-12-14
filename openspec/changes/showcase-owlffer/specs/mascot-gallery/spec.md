## ADDED Requirements

### Requirement: Public gallery

The website SHALL expose all eleven numbered expressions and the Chrome save nod at /owlffer without requiring sign-in.

#### Scenario: Narrow phone

- **WHEN** a signed-out visitor opens the gallery from the footer on a 320 pixel wide screen
- **THEN** all twelve expressions are selectable without horizontal page scrolling

#### Scenario: Direct link

- **WHEN** a visitor opens a link with a known pose
- **THEN** the matching artwork and caption are featured
- **AND** an unknown pose falls back to the searching owl

### Requirement: Preview controls

The gallery SHALL keep thumbnails still, allow replay and still previews of the selected expression, and honor reduced motion.

#### Scenario: Browse and replay

- **WHEN** a visitor selects an expression with the keyboard or pointer
- **THEN** the featured expression changes and the visitor can replay it or hold a still across selections

#### Scenario: Reduced motion

- **WHEN** the system requests reduced motion
- **THEN** the artwork remains still and selection stays available
