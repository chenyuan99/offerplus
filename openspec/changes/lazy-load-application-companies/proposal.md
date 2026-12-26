# Proposal

## Why

Typing the company name on every new application can produce inconsistent spellings. Suggestions can reuse known names without making the form wait for a directory to load.

## What Changes

- Open a searchable company dropdown on demand and load additional matches in pages.
- Allow selection by keyboard or pointer and preserve manual entry.

## Capabilities

### New Capabilities

- `application-company-suggestions` covers the company field on Add Application.

### Modified Capabilities

None.

## Impact

The application form reads a new Supabase function over the user's applications and public job postings. Application writes and the edit page stay unchanged.
