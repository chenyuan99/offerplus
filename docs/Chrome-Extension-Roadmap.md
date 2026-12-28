# OfferPlus Chrome extension implementation roadmap

**Proposed release 0.1 · Planning only · Target branch `develop`**

A user opens a job, checks prior applications, cooldowns and sponsorship evidence, then saves it for later. After submitting on the employer's site, they can record that event in OfferPlus. Saving a role must leave application counts unchanged.

**First deliverable** — Install an unpacked extension, click its icon on a sample job, and review an editable preview locally. This proves the browser workflow before any account data is connected.

## Milestones and dependencies

The estimates assume one engineer, existing Supabase infrastructure and the current Agent API. They measure effort in engineering days. Chrome Web Store review time is external.

| ID | Deliverable | Depends on | Days | Evidence to close |
|---|---|---|---:|---|
| M1 | Extension shell and shared contracts | Current `develop` | 1–2 | Unpacked build, manifest check and sample preview |
| M2 | Account connection and scoped sessions | M1 | 2–3 | Sign-in, scope and revocation tests |
| M3 | Listing extraction and correction | M1 | 2–3 | Five extraction paths and navigation tests |
| M4 | Saved jobs and application tracking | M2 and M3 | 2–3 | Two-user database tests and dashboard demonstration |
| M5 | Duplicates, cooldowns and sponsorship checks | M4 | 3–5 | Job-check fixtures and partial failure tests |
| M6 | Release candidate and store package | M1–M5 accepted | 3–5 | Signed-off browser test matrix, privacy review and ZIP |
| | **0.1 core release** | | **13–21** | |
| M7 | Opt-in ResumeGPT analysis | M6 | 2–3 | Score parity and request inspection |
| M8 | Saved jobs and evaluation through local MCP | M6 | 2–4 | MCP protocol and cross-client tests |
| | **Through 0.2** | | **17–28** | |

M2 and M3 can run in parallel after the M1 contracts settle. M4 is where they join. M7 and M8 are independent follow-ups. Hosted MCP, a local Node process and iOS changes are unnecessary for 0.1.

**Re-estimate after M2 and M3.** The original design's range assumes that existing sign-in can support the extension callback and that the four supported sites expose reliable identifiers. If either assumption fails, update the schedule before committing to a store date. A private preview can ship with verified adapters while the remaining ones stay disabled.

## Acceptance criteria for 0.1

### M1 · Install and preview

- A clean checkout builds a WXT, React and TypeScript Manifest V3 package. Clicking the icon in Chrome opens the side panel without errors or a running web development server.
- The manifest requests only `activeTab`, `scripting`, `storage`, `identity` and the configured API origin. No persistent job-board access is granted. Opening a page alone causes zero extraction or API calls.
- Clicking the icon reads a fixture in an isolated script and displays editable fields. Invalid messages and page-originated write requests are rejected. Restarting the worker does not break the next capture.

### M2 · Connect an account

- A signed-in user approves access on OfferPlus and returns to the extension. A signed-out user can complete login first. Cancelling leaves the user disconnected.
- Tests reject an unexpected redirect, mismatched state, invalid PKCE verifier, reused code, expired or revoked token and a write without its scope. Existing Agent API and local MCP credentials still work.
- Session data survives worker suspension. Logout, revocation and account switching clear private cached results. Inspection finds no tokens in page scripts, logs, persistent preferences or the release bundle.

### M3 · Capture the selected job

- LinkedIn, Greenhouse, Lever, Workday and generic `JobPosting` JSON-LD each have at least one successful fixture and one incomplete or ambiguous fixture. Verify title, employer, canonical URL, source and available job ID.
- Switching jobs on a single-page site invalidates the old preview and late responses. Two jobs at one company remain distinct after tracking parameters are removed.
- Missing or conflicting fields prompt correction. Unsupported pages offer manual entry. Page HTML renders as inert text. A network trace shows no form contents, full page HTML or full description leaving the browser.

### M4 · Save and record

- **Save job** creates one owner-only bookmark visible in the extension and the web app's new Saved jobs view. The application count and applied dates remain unchanged.
- **Mark as applied** requires confirmation of an external submission and its date. Concurrent clicks or a retry after a timeout return the same application ID, with one creation event attributed to `chrome-extension`. The action never submits an employer form.
- The dashboard refreshes on focus and opens the correct `/edit/:id`. Attempts by a second account to read, change or convert the first user's bookmark fail through both the API and direct database access.

### M5 · Evaluate a listing

- An exact job ID or canonical URL match opens the existing record. A similar employer and title prompt review. Tests include a prior application created outside the extension, a soft-deleted row and a repeat title with a new requisition.
- The side panel reproduces the existing cooldown states, including active, unknown end, alias review, scheduled, expired, cleared and untracked. A timeout shows **Check unavailable**. Neither an untracked employer nor an outage is presented as clearance.
- Historical H-1B counts show the matched employer and period. Explicit support, denial and missing sponsorship language come from the listing separately. A denial remains visible even with positive filing history. An ambiguous employer requires review.
- A failed lookup leaves other results available. Saving a bookmark remains possible, and a failed write never shows success.

### M6 · Verify and package

- Run the packaged build in a clean Chrome profile. Verify one live listing from each supported platform and one generic page, then exercise save, reopen, record, dashboard refresh and logout using test accounts. Record browser version, build SHA, platform, date and result without personal data.
- Test offline recovery, worker suspension, expired sessions and navigation during a check. Block release on any cross-account leak, duplicate creation, unintended submission or false success.
- Verify the store ZIP matches the tested build. Review permissions, privacy disclosures, data retention, support instructions and rollback steps. Store submission and approval are separate from package readiness.

## Follow-up release 0.2

| Milestone | Acceptance criteria |
|---|---|
| M7 · ResumeGPT | Only **Analyze resume** sends the reviewed description to `POST /resume/analyze` with the additional scope. Compare scores and keyword lists with web results on the same fixtures. Handle missing profiles and the 20,000-character limit. The extension never downloads the stored resume. |
| M8 · Local MCP | Test `save_job`, `list_saved_jobs`, `check_job` and `get_employer_sponsorship` through the MCP client. A Chrome bookmark appears once for the same account, remains invisible to another account and returns the same checks as the extension. Existing tools still pass. |

The 0.2.0 candidate uses one side panel and temporary tab access. See the [store draft](chrome-panel/README.md) for reviewed autofill and the three supported form adapters. Future adapters need a privacy review. Automatic submission is out of scope.

## Delivery and release controls

1. Start from current `develop`. Establish an extension CI job in M1. Use the [implementation checklist](../openspec/changes/add-chrome-extension/tasks.md) and [behavioral scenarios](../openspec/changes/add-chrome-extension/specs/chrome-extension/spec.md) for 0.1. Check off tasks only after verifying the behavior.
2. Land additive migrations before dependent handlers and clients. Rehearse on a representative schema with two test users. Merging to `develop` applies pending migrations. Keep extension access disabled until API and web checks pass.
3. For each implementation PR, run relevant behavioral tests, strict OpenSpec validation and Duvet coverage. Verify SonarCloud Code Analysis on the latest commit before merging. Attach results to the PR.
4. Enable a private pilot first. If a site changes, disable its adapter and retain manual entry. If authorization or writes fail, suspend extension requests, revoke affected grants and preserve saved data. Retest before restoring access.

See the [technical decisions](../openspec/changes/add-chrome-extension/design.md) for API boundaries, identity rules and deployment order.
