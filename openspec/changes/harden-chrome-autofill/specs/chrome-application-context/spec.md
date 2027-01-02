## ADDED Requirements

### Requirement: Incomplete Workday evidence

The panel SHALL offer local confirmation for consistent incomplete Workday forms within the original five seconds without treating a URL hint as a verified listing.

#### Scenario: Direct application or new requisition
- **WHEN** the title and structured ID are missing but the current employer and requisition address agree
- **THEN** the title and employer are editable at timeout and after retry, previous job details are absent and confirmation enables only local review

### Requirement: Conflicting Workday evidence

The extension SHALL block recovery and filling whenever a public Workday label or structured posting destination contradicts the current job.

#### Scenario: Secondary evidence changes
- **WHEN** a second job heading or employer disagrees or a posting URL changes tenant or requisition
- **THEN** capture withholds the job and a pending review cannot write any answer

### Requirement: Live field consent

Each approved field SHALL require current consent from the reviewing panel for the same connection, grant, job, tab, document and form at execution time.

#### Scenario: Delayed injection
- **WHEN** a session changes after dispatch or consent, form or deadline changes between two writes
- **THEN** the next write is refused and a new review is required

#### Scenario: Revoked while a positive reply is in transit
- **WHEN** the user cancels, leaves Autofill, disconnects, renews or changes accounts, or the grant, deadline, job, tab, document or form changes before an approved field is edited
- **THEN** the delayed reply cannot change that field or later fields, earlier entries stay in place and another attempt requires fresh review

### Requirement: Session deadline

The extension SHALL refuse authenticated requests and results at or after session expiry.

#### Scenario: Last request preparation
- **WHEN** the clock reaches expiry during preparation of Check, Save or grant verification or while decoding a response
- **THEN** no expired request is sent and no expired result is used

### Requirement: Expiry recovery

The panel SHALL clear expired reviews and provide reconnection independently of page capture without removing a newer session.

#### Scenario: Delayed page or storage
- **WHEN** the deadline passes while page access is unavailable or a storage change arrives before the timer
- **THEN** a visible expiry notice and consent action remain available and delayed cleanup preserves a renewed connection
