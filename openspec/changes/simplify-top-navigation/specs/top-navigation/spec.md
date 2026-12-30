## ADDED Requirements

### Requirement: Responsive destinations

The fixed 64px navigation SHALL show signed-in page links in two ordered text groups without icons, counts or Add Application.

#### Scenario: Desktop

- **WHEN** a signed-in viewport is at least 1024px wide
- **THEN** Dashboard, Saved Jobs, Referrals and Reapply precede a wider gap and JobGPT, ResumeGPT and InterviewGPT on one line

#### Scenario: Mobile

- **WHEN** a signed-in user opens the full-width menu below 1024px
- **THEN** the same two groups precede the account controls

### Requirement: Current destination

Only the current destination SHALL have bold text, a 2px brand underline and aria-current="page".

#### Scenario: Route change

- **WHEN** a user navigates to a page or an InterviewGPT subpage
- **THEN** the matching destination is marked and the previous mark is cleared

### Requirement: Account disclosure

Signed-in navigation SHALL reveal the email only inside the open menu, followed by Profile, Install OfferPlus when available, Theme and Sign out.

#### Scenario: Keyboard and pointer

- **WHEN** a user opens the account disclosure with Enter or Space
- **THEN** Tab reaches Profile and Escape closes the disclosure and returns focus to its button
- **AND** clicking outside dismisses the disclosure

#### Scenario: Deferred installation

- **WHEN** the browser offers installation while the menu is closed
- **THEN** the action is available on opening until consumed or installed

### Requirement: Public navigation

Signed-out navigation SHALL offer InterviewGPT, Login and Register with the theme switch in the bar.

#### Scenario: Visitor

- **WHEN** a visitor opens the phone menu
- **THEN** the public links are available without account controls
