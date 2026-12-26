## Purpose

Help users enter a company name quickly while keeping new employers easy to add.

## ADDED Requirements

### Requirement: Company sources

Suggestions SHALL return distinct matching names from the user's live applications and active public job postings in bounded pages.

#### Scenario: Search across sources

- **WHEN** a user searches for part of a company name
- **THEN** matching names appear once regardless of case and exclude hidden postings, inactive postings, deleted applications and other users' private entries

### Requirement: Lazy loading

Add Application SHALL load suggestions only when the company field opens, page through matches on demand and ignore stale searches.

#### Scenario: Browse and refine

- **WHEN** a user opens the field and scrolls near the end
- **THEN** the next page appends to the initial suggestions if available

#### Scenario: Search while loading

- **WHEN** a user changes the query during a request
- **THEN** only matches for the latest query appear

### Requirement: Company entry

Users SHALL be able to select a company by pointer or keyboard or submit a typed name even when suggestions fail.

#### Scenario: Choose a name

- **WHEN** a user clicks a result or presses Enter on a highlighted result
- **THEN** the field takes that name and the dropdown closes without submitting the form

#### Scenario: Enter a new company

- **WHEN** no companies match or the lookup fails
- **THEN** the field explains that manual entry remains available and the typed name can be saved

### Requirement: Editing a company

Edit Application SHALL show the saved company, load suggestions only on interaction and allow saving a selected, typed or blank name.

#### Scenario: Review an existing company

- **WHEN** the user opens the company field and dismisses the suggestions
- **THEN** the previously loaded name remains in the field

#### Scenario: Correct an employer

- **WHEN** the user selects a suggestion or edits the name and saves
- **THEN** the application reflects that name and retains unrelated fields
