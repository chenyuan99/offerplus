# Spec Delta

## Purpose
Let signed-in candidates manage the same opportunities across iPhone and web.

## ADDED Requirements

### Requirement: Tracker
The iOS tracker SHALL use adaptive burgundy and mint, show employer logos with initials as fallback and combine tappable stage counts with search.

#### Scenario: Select a group
- **WHEN** a candidate selects Offers and enters a company name
- **THEN** only offers and acceptances matching that name appear

### Requirement: Saved roles
The app and Share Extension SHALL require review of an HTTPS listing and save it to the signed-in account without applying.

#### Scenario: Shared listing
- **WHEN** the user confirms a valid link, company and role
- **THEN** the existing listing service returns the bookmark or matching application and Saved Jobs refreshes on return

### Requirement: Reapplication
The app SHALL show employer cooldowns, keep unknown expiry blocked and allow optional local reminders for future eligibility dates.

#### Scenario: Eligibility changes
- **WHEN** the app refreshes after a cooldown is cleared
- **THEN** the corresponding pending reminder is removed

### Requirement: Confirmation
Application details SHALL show only the confirmed submitted resume and distinguish unavailable data from an unconfirmed submission.

#### Scenario: Draft only
- **WHEN** an application has a draft but no confirmation
- **THEN** the app shows no confirmed submission
