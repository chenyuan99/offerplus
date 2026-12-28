# Spec Delta

## Purpose

Let visitors explore Swelist and its demo without requiring an OfferPlus session.

## ADDED Requirements

### Requirement: Public boundary

Both Swelist URL forms SHALL serve the standalone guide and only its named public assets without session or private data requests.

#### Scenario: Direct navigation
- **WHEN** a visitor opens or refreshes either form with or without a session
- **THEN** the guide loads independently, unknown children return 404 and private links still use guarded pages

### Requirement: Guide navigation

The guide SHALL preserve section navigation, keyboard access and signed-out command copying.

#### Scenario: Follow a bookmark
- **WHEN** a visitor opens a section or returns through history
- **THEN** the section remains visible and the next Tab continues from it

### Requirement: Public demo

The guide SHALL provide the narrated demo with native playback, English captions, a transcript and a direct media link.

#### Scenario: Play the demo
- **WHEN** a signed-out visitor seeks in the video
- **THEN** the browser can retrieve byte ranges and display the matching captions

### Requirement: Reviewed export

The guide SHALL publish the Swelist title, canonical sharing metadata and versioned styles and scripts from one reviewed source.

#### Scenario: Refresh a cached guide
- **WHEN** a visitor reloads after a release
- **THEN** HTML revalidates and references the matching local assets
