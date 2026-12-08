## ADDED Requirements

### Requirement: Shared resume context
The system SHALL load only the authenticated user's canonical profile resume for JobGPT and include it in an AI request only when the user explicitly selects it.

#### Scenario: Shared resume is available
- **WHEN** an authenticated user opens JobGPT with a saved profile resume
- **THEN** JobGPT displays its availability and links to Profile settings
- **AND** no resume text is sent to the AI provider until the user selects it and generates a response

#### Scenario: No profile resume
- **WHEN** no canonical resume exists
- **THEN** the user can still generate using their manually entered prompt
- **AND** JobGPT links to Profile to import or edit their resume

#### Scenario: Account changes
- **WHEN** the authenticated account changes
- **THEN** JobGPT discards the preceding account's resume and draft

### Requirement: Authenticated server-side AI
The system SHALL generate JobGPT responses through an authenticated Edge Function using server-only provider credentials and explicit consent, with bounded inputs and sanitized errors.

#### Scenario: Generate a response
- **WHEN** a signed-in user explicitly consents and submits a valid JobGPT request
- **THEN** the Edge Function validates the mode and inputs, uses a server-approved model, and returns the generated response
- **AND** the frontend does not use a provider API key

#### Scenario: Invalid or unauthorized request
- **WHEN** authentication or consent is missing, or inputs exceed permitted bounds
- **THEN** the request is rejected before contacting the provider

#### Scenario: Provider failure
- **WHEN** the provider fails or rate limits a request
- **THEN** the server returns a sanitized error and the user's draft remains editable
