## ADDED Requirements

### Requirement: Pending searches

Job postings, companies, company details, internships and H-1B filings SHALL label pending requests immediately and delay the searching pose for at least 250 milliseconds.

#### Scenario: Slow page

- **WHEN** a page is still waiting after the delay
- **THEN** its loading label remains visible alongside one searching pose

#### Scenario: Fast page

- **WHEN** a request finishes before the delay
- **THEN** the loading pose never appears and the response renders immediately

#### Scenario: Pending filings

- **WHEN** filings are loading
- **THEN** the search controls remain visible above the status
- **AND** a failure replaces the loading status with retry guidance

#### Scenario: Editing a filter

- **WHEN** the user edits a filing filter
- **THEN** the delay starts only when the debounced request begins

### Requirement: Search completion

Company, job and filing searches SHALL show the empty message without replaying the searching animation immediately after a visible loader.

#### Scenario: Slow search with no records

- **WHEN** a long search returns zero records
- **THEN** the loading status disappears and the empty result does not restart the animation
