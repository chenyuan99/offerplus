# Spec Delta

## Purpose
Provide public help and safe control over the same OfferPlus account on iOS and the web.

## ADDED Requirements

### Requirement: Access
The iOS app SHALL offer native Apple sign-in and require explicit confirmation in account settings before requesting deletion.

#### Scenario: Cancel deletion
- **WHEN** a signed-in person leaves confirmation incomplete
- **THEN** the app makes no deletion request

### Requirement: Sharing
The iOS targets SHALL use shared Keychain credentials and isolate cached applications by account.

#### Scenario: Change users
- **WHEN** another account signs in
- **THEN** the widget cannot read the previous account's snapshot as its own

### Requirement: Removal
The server SHALL require a recent verified session and remove only the confirmed account and its files.

#### Scenario: Mismatched account
- **WHEN** a caller confirms a different owner
- **THEN** no files or users are deleted

### Requirement: Information
The website SHALL provide public privacy and support pages covering iOS data and account deletion.

#### Scenario: Need help before login
- **WHEN** a visitor opens support
- **THEN** contact and privacy links are available without signing in
