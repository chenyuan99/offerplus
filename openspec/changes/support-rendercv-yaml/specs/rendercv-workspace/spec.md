## ADDED Requirements

### Requirement: Native editing
ResumeGPT SHALL preview native RenderCV YAML and support structured and source edits while preserving untouched document fields.

#### Scenario: Edit a rich file
- **WHEN** a user imports a YAML or YML file and edits their name
- **THEN** custom sections, dates, Unicode, comments, styling, locale and settings survive

#### Scenario: Invalid replacement
- **WHEN** a file fails parsing or schema validation
- **THEN** the workspace reports the problem and leaves the prior draft intact

### Requirement: Version fidelity
ResumeGPT SHALL save owner-scoped YAML snapshots with readable matching text and restore and download the selected source without altering plain versions or submitted files.

#### Scenario: Switch and restore
- **WHEN** an owner switches versions and restores an earlier copy
- **THEN** the matching text and original bytes correspond to the chosen version and saving creates a new row

#### Scenario: Legacy files
- **WHEN** a user opens a text version or retrieves a submission
- **THEN** existing document exports and exact original downloads remain available

### Requirement: Isolated rendering
OfferPlus SHALL authenticate rendering requests and run the pinned RenderCV CLI in a bounded offline container that rejects unsafe inputs and returns only a successful PDF or a safe diagnostic.

#### Scenario: Generate a PDF
- **WHEN** a signed-in user renders the synthetic examples
- **THEN** the official renderer produces PDFs with the expected text

#### Scenario: Reject unsafe work
- **WHEN** authentication fails or a document exceeds limits or requests assets, code or external design or locale files
- **THEN** the job returns an error without exposing file contents

#### Scenario: Preserve local output preferences
- **WHEN** the native file contains output paths or generation switches
- **THEN** the saved source retains those settings and the isolated renderer ignores them

### Requirement: Coverage reports
CI SHALL verify that test coverage resolves to repository files and includes executed lines from the web workspace, shared comparison and isolated renderer before analysis.

#### Scenario: Complete reports
- **WHEN** Vitest and Python tests run with coverage
- **THEN** their LCOV and Cobertura reports identify the tested source files relative to the repository root

#### Scenario: Missing evidence
- **WHEN** a report is absent, empty, has an unresolved source or lacks hits for a required component
- **THEN** the coverage check fails before uploading results
