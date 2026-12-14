## ADDED Requirements

### Requirement: Motion pack

The exporter SHALL generate five 3.2 second animations at 128 and 512 pixels, representative stills and a combined preview.

#### Scenario: Export the second set

- **WHEN** a designer runs the renderer in an empty output directory
- **THEN** searching, waiting, mail, encouragement and accepted each have a small GIF, a large GIF and a PNG still
- **AND** one animated preview shows the set together

#### Scenario: Review the output

- **WHEN** the export is verified
- **THEN** the decoded GIFs have the expected dimensions, multiple distinct frames and 3.2 seconds per cycle
