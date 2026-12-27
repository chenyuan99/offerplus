## ADDED Requirements

### Requirement: Independent specification registration

The generator SHALL register active deltas and explicitly selected accepted specs once in stable path order, excluding archives.

#### Scenario: Concurrent changes to one capability

- **WHEN** two active changes target the same capability and another change is archived
- **THEN** both active paths occur once and no archived path appears

#### Scenario: Synchronization

- **WHEN** a feature selects a synchronized accepted spec and its active change is archived
- **THEN** regeneration includes that accepted spec and leaves other accepted specs out

### Requirement: Source classification

The generator SHALL emit each matched source once, giving tests precedence and preserving Python and SQL comment syntax.

#### Scenario: Overlapping patterns

- **WHEN** shared patterns match a test file and a feature selects it as a test
- **THEN** the config lists it only as a test and retains the language's citation delimiters
