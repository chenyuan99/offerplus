## ADDED Requirements

### Requirement: Career prompts
The CLI SHALL support why-company with required background, behavioral with a STAR prompt and optional resume excerpt, and ask with a supplied question.

#### Scenario: Tailor a company answer
- **WHEN** an applicant supplies a company and background
- **THEN** the request includes both inputs

#### Scenario: Prepare an interview answer
- **WHEN** an applicant provides a readable resume with a behavioral question
- **THEN** the request includes the question and at most the first 2,000 characters of the resume

#### Scenario: Ask a question
- **WHEN** an applicant submits a general career question
- **THEN** the question is sent unchanged

### Requirement: Generation and output
The CLI SHALL require OPENAI_API_KEY, honor a model override, print a successful answer and copy it only on request.

#### Scenario: Missing credentials
- **WHEN** the key is absent
- **THEN** the command fails before sending the request

#### Scenario: Clipboard unavailable
- **WHEN** a copy request fails after generation
- **THEN** the answer remains visible and the command warns the applicant
