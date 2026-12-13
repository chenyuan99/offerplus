## ADDED Requirements

### Requirement: Working registration form

The production app SHALL render email and password registration with Google and GitHub options at /register for signed-out visitors.

#### Scenario: Visitor opens registration

- **WHEN** a visitor opens or reloads /register, follows Get started or Register, or chooses create a new account from sign-in
- **THEN** the registration form renders without a runtime error

### Requirement: Registration recovery

The registration page SHALL keep a sign-in link and a retry action available if the form fails to render.

#### Scenario: Form render fails

- **WHEN** the registration widget throws during rendering
- **THEN** a message explains the failure and the visitor can retry the form or open /login
