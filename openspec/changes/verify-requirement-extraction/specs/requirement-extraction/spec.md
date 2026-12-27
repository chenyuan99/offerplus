## Purpose

Keep tracked requirements visible when OpenSpec and Duvet interpret wording differently.

## ADDED Requirements

### Requirement: Reviewed obligations

The extraction check SHALL reject missing mandatory bodies and differences between fresh registered obligations and the reviewed inventory.

#### Scenario: Matching active and selected accepted specs

- **WHEN** the registered requirements match the inventory and only wording warnings remain
- **THEN** the extraction check succeeds and shows the warnings

#### Scenario: Lowercase keyword

- **WHEN** the only mandatory keyword becomes lowercase in a body and both references
- **THEN** the check fails even with old extraction files and a passing citation report

#### Scenario: Equal count replacement

- **WHEN** an obligation is replaced without changing the total
- **THEN** the check fails and identifies the lost and new obligations without updating the inventory
