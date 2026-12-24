## ADDED Requirements

### Requirement: Private counters
OfferPlus SHALL aggregate fixed actions by authenticated account and UTC day in private Supabase storage and restrict usage reports to operators.

#### Scenario: Repeated events
- **WHEN** two accounts record the same action three times in total
- **THEN** the operator sees three actions and two active accounts and app roles cannot read the report

### Requirement: Bookmark attribution
OfferPlus SHALL distinguish new swelist bookmarks from repeated saves on the server without collecting CLI searches.

#### Scenario: Existing bookmark
- **WHEN** swelist saves an existing link from another channel
- **THEN** count a repeat without changing its original source

### Requirement: Web actions
The web app SHALL send only fixed action names for signed-in product interactions and continue working if measurement fails.

#### Scenario: Unavailable measurement
- **WHEN** the usage request fails after saving
- **THEN** the user still sees their successful save
