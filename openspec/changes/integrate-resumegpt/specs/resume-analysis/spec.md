# Spec Delta

## Purpose
Enable job seekers to analyze, compare and manage their own resumes in the OfferPlus workflow with transparent evidence and optional AI assistance.

## ADDED Requirements

### Requirement: Explainable resume matching
The system SHALL compare a resume and job description using deterministic token similarity and report matched and missing keywords, with scores clearly labeled as similarity rather than hiring probability.

#### Scenario: Lexical comparison
- **WHEN** a resume and job description contain shared technical terms
- **THEN** the system reports term-frequency cosine similarity, distinct keyword coverage and matched and missing terms

#### Scenario: Rank job descriptions
- **WHEN** multiple job descriptions are compared against the same resume
- **THEN** results are ordered by descending lexical similarity with a stable tie order

### Requirement: Resume analysis workspace
The system SHALL provide an authenticated ResumeGPT workspace that accepts resume and job description text, displays the analysis, and offers optional user-initiated evidence-based tailoring guidance.

#### Scenario: Local analysis
- **WHEN** a signed-in user enters or selects a resume and pastes a job description
- **THEN** the workspace displays lexical results without an external AI call

#### Scenario: Review a match and revise the draft
- **WHEN** the user compares the two editors on a phone or desktop
- **THEN** show both character counts and place local results immediately after the editors
- **AND** let the user return to the resume or saved versions without losing the job description
- **AND** remove outdated results when either input changes

#### Scenario: Tailoring guidance
- **WHEN** the user explicitly requests AI guidance after disclosure
- **THEN** only suggestions grounded in exact resume and job description evidence are displayed; the resume is not automatically rewritten

### Requirement: User-owned resume versions
The system SHALL let authenticated users create and select named resume text versions and associate a version and similarity result with their own application without exposing another user's data.

#### Scenario: Save and link
- **WHEN** a user saves and selects a resume version and links it to their own tracked application
- **THEN** the version and optional similarity summary are associated without modifying the application record

#### Scenario: Cross-account links rejected
- **WHEN** a caller attempts to read or link another user's version or application
- **THEN** ownership rules prevent the operation

### Requirement: Semantic similarity
The system SHALL support optional embedding-based similarity separately from lexical similarity and SHALL reject incompatible or invalid vectors.

#### Scenario: Compare embeddings
- **WHEN** the user explicitly requests semantic comparison and the provider supplies compatible nonzero finite vectors
- **THEN** the system reports embedding cosine similarity separately from the lexical score

#### Scenario: Provider unavailable or invalid vectors
- **WHEN** the provider is unavailable or its vectors are invalid
- **THEN** the semantic request reports an error without invalidating lexical analysis

### Requirement: Agent access
The system SHALL expose resume matching to authenticated Agent API and MCP clients using the same matching semantics as the web interface.

#### Scenario: Agent analyzes supplied text
- **WHEN** an authenticated agent sends valid resume and job description text
- **THEN** it receives the shared deterministic analysis

#### Scenario: Agent uses current resume
- **WHEN** an authenticated agent omits resume text
- **THEN** only its own stored profile resume text is used, or an actionable error is returned
