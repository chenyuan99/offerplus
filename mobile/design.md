# OfferPlus iOS — Design System

## Brand Colors

| Token | Hex | Usage |
|---|---|---|
| Primary | `#861F41` | Buttons, links, accent, navigation tint |
| Primary Dark | `#621531` | Pressed states, gradients |
| Mint | `#A9D6C5` | App icon background |
| Cream | `#FFF1CE` | Owl’ffer’s face |

The iOS accent matches the web primary in light mode and uses rose `#FF9DBA` in dark mode. OwlMint surfaces use `#DEF5EA` and `#153D34`.

---

## App Icon

The iOS icon uses the calm Owl’ffer pose (H1) on mint. Keep the full square
artwork in `mobile/Assets/logo-source.png`. iOS applies the rounded corners.

Use an opaque RGB PNG at least 1024 pixels wide. From the repository root
on macOS, regenerate the 13 sizes in `mobile/OffersPlus/Assets.xcassets/AppIcon.appiconset/`
with the built-in `sips` tool.

```bash
bash mobile/Assets/generate-icons.sh
```

---

## Typography

Follows iOS system defaults (SF Pro). No custom fonts.

| Style | SwiftUI | Usage |
|---|---|---|
| App title | `.largeTitle.bold()` | Login screen heading |
| Section heading | `.headline` | Company name in list rows |
| Body | `.subheadline` | Job title in list rows |
| Caption | `.caption` | Dates, secondary labels |
| Badge | `.caption.weight(.semibold)` | Status pills |

---

## Status Colors

| Status | Color | Hex |
|---|---|---|
| Applied | Blue | system blue |
| In Progress | Orange | system orange |
| Interview | Orange | system orange |
| OA | Purple | system purple |
| VO | Indigo | system indigo |
| Offer / Accepted | Green | system green |
| Rejected | Red | system red |
| Unknown | Gray | system gray |

Status colors use system semantic colors so they adapt correctly to light/dark mode.

---

## Components

### Sign-in

Show enabled methods in Apple, Google, LinkedIn, GitHub, then email order. Keep the native Apple control. Use matching full-width bordered buttons for browser providers, with a decorative 24 pt LinkedIn mark. Wrap the label and keep a 44 pt minimum target. The selected row alone shows progress. Cancellation returns focus quietly. Announce a neutral retry message on failure. Stack help links at accessibility sizes.

Restore Applications, Saved or Reapply only for the current account. A successful empty Applications read identifies the current account, offers sign-out and suggests the original method. Failed reads keep a retry action after dismissing the error.

### Account settings

The profile button in Applications opens Settings. The summary shows connected providers. Open Your profile to see the email address and extension connection. The logo switch uses initials when off. Help, privacy and terms are also accessible before sign-in.

Deletion requires a signed-in owner, typed confirmation and a final destructive alert showing the account email. Cancel leaves the account intact. See [Build 3 rollout](build-3.md) for server and signing dependencies.

### Applications

- Add requires a company and role with visible text. Keep the draft on failure. Pin recovery guidance above the keyboard and move accessibility focus to it. Allow retry after sign-in failure or a confirmed denial. When the result is uncertain, disable Add and explain that closing the sheet refreshes the list. Offer a refresh retry if the list cannot be verified. Reserve the saved notice for a confirmed response.
- Show progress during submission. Reserve space for feedback below the scrolling form. Keep the active Notes line and caret above it with the keyboard open, including at the largest accessibility text size. Offer Sign in after session failure. Keep uncertain drafts in memory under the original account through Close, swipe and refresh. Let the owner review the details or swipe to discard the draft. A refresh alone cannot establish that the request failed.
- Six tappable stage counts use 44 pt targets. The selected stage combines with company and title search. The filter menu exposes individual stages.
- The mint Owl’ffer banner opens the same group as Prep, including interviews, online assessments and virtual onsites.
- Rows show a 44 pt employer mark, company, colored status, up to two lines of job title and a secondary date. Show the UTC calendar day for application timestamps and the literal day for date-only values. Status text adjusts brightness for contrast.
- The detail sheet reads the confirmed version name separately. Opening it fetches the confirmed text on demand. Unconfirmed and unavailable states stay distinct.

### Saved Jobs

The app and Share Extension use the same review form. Check the HTTPS link, company and title before saving. The listing service reuses matching bookmarks and preserves descriptions. Keep each Share sheet tied to the sign-in that opened it. After an uncertain save, hide the form and ask the user to check Saved Jobs and Applications before sharing again.

### Reapply

The date fields use UTC calendar days to match the web. Unknown end dates keep active restrictions blocked. The bell opts into a one-time reminder at 9 am local time on the eligible day, or at midnight UTC if later. A refresh updates reminders when dates change. Clearing a record or signing out removes its pending reminders. Verify employer policy before applying.

## Build configuration

Use `mobile/project.yml` to regenerate the project with XcodeGen. The app, widget and Share Extension share `group.io.offerplus` and the same build number. Provision `io.offerplus.share` with that group for distribution.

For logos, set `LOGO_DEV_PUBLISHABLE_KEY` to the web dashboard’s public Logo.dev key in the ignored `mobile/Local.xcconfig` or supply it as an Xcode build setting. Only employer domains or names are used for lookup. Missing keys, invalid input, failed lookups and offline loading fall back to initials.

---

## Motion

Owl’ffer respects Reduce Motion. Navigation uses native SwiftUI transitions.
- `.sheet` presentation for Add / Edit / Detail views
- List swipe actions use native spring physics
- Pull-to-refresh uses native `refreshable` modifier

---

## Dark Mode

Use dynamic foreground colors and the adaptive AccentColor and OwlMint assets. Logos retain a white backing so transparent artwork stays readable.

---

## Web ↔ iOS Parity

| Element | Web | iOS |
|---|---|---|
| Primary color | `#861F41` | `AccentColor` (#861F41) |
| Company name extraction | `extractCompanyNameFromUrl()` in TS | `CompanyNameExtractor.extract()` in Swift |
| Status labels | Same strings | Same `displayName` values |
| Data source | Supabase JS SDK | supabase-swift SDK, same project |
| Auth | Supabase email + Google OAuth | Password, email links, enabled OAuth providers and native Apple sign-in |
