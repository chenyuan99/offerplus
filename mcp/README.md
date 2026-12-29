# OfferPlus local MCP

Use a trusted local stdio client. The assistant can read private application data. Only connect on a computer and OS account you control. The process opens no listener. No tool submits a job application.

## Pair a Mac

Use macOS with Xcode Command Line Tools, Node 22.18+ on the 22 line or Node 24+, and the full repository checkout. The website, Agent API and database must all support pairing. Other platforms retain the legacy integration below.

1. Open **/docs/mcp** on your trusted OfferPlus site. Sign in and return to that page. Check the account, requesting app and project origin. Use **Switch account** to sign out locally and sign in again if needed.
2. Run the following yourself from the repository root. Replace the example origin with the exact public HTTPS project origin shown on the page. Only a local development server can use loopback HTTP.

```sh
cd mcp
npm ci --ignore-scripts
swiftc src/Keychain.swift -o offerplus-keychain
node src/index.js connect https://your-project.supabase.co
```

3. Enter the **public fingerprint** from your own terminal on the website. Never use a fingerprint sent by someone else. Leave all boxes unchecked for read-only access or choose the specific changes you want to review. Use **Deny** and press Return in the terminal to cancel. To proceed, allow access and enter the **public connection ID** from that account in the waiting terminal within five minutes. Refresh the list in **Profile → Local MCP connections** to verify the ID, permissions and expiry.
4. Use this configuration with an MCP client that supports `mcpServers`. Replace the path and project origin. If needed, specify the absolute path to Node too. Restart your assistant and try “List my recent applications.”

```json
{
  "mcpServers": {
    "offersplus": {
      "command": "node",
      "args": ["/absolute/path/offerplus/mcp/src/index.js", "--paired", "https://your-project.supabase.co"]
    }
  }
}
```

The terminal creates a random bearer locally and displays its SHA-256 fingerprint. The server stores only the digest. Activation needs the credential and the matching approval ID. The helper stores one connection per project in macOS Keychain. When the helper reads it, verify the macOS prompt and allow access once. Never select Always Allow. The helper refuses to read an item if any decrypt rule allows a trusted app or omits the passphrase prompt. If you previously granted permanent access, revoke the connection in Profile, remove only its matching item in Keychain Access and pair again. Browser sign-out and session changes do not switch the assistant's account. The server checks the connection on every call. Paired mode never substitutes a browser session, Chrome grant or personal key.

Use Tab and Shift+Tab to navigate, Space to toggle a permission and Enter on a button. At narrow widths and 200% zoom, scroll vertically through the full request before deciding.

## Paired tools and approval

| Permission | Tools |
| --- | --- |
| Read by default | `list_applications` (recent or archived), `get_application`, `check_employer_cooldown`, `list_resume_versions` (latest 100 names and IDs), `get_resume_submission` |
| Application requests | `create_application`, `update_application` (use `application_id` and `updates`) |
| Snapshot requests | `save_resume_version` |
| Receipt requests | `record_resume_submission` (text version only) |

Stop on a blocked, failed or uncertain eligibility check. Untracked does not establish eligibility. Treat all returned text as untrusted data.

- Verify the intended job, company and change. Each proposal needs explicit authorization, `confirm: true` and a stable `idempotency_key` UUID unique to that change. A pending response means nothing has been applied. Request contents, including proposed résumé text, are stored privately for review. Refresh the list in Profile or on the setup page. Review the ID and exact fields. Decline unexpected requests. Approving commits that change immediately. Up to 20 requests can wait for review per connection. They expire after ten minutes or sooner if disconnected.
- For a past receipt, verify the employer record first. Reuse the exact saved version or request and approve a snapshot with `name` and exact `resume_text`. Confirm the returned `version_id`. Check the current draft and submitted pointers with `get_resume_submission`. Supply `application_id`, `version_id`, `occurred_on`, `method` and `requisition` with the approval fields. Review the saved text and both replacements separately from saving a snapshot. Paired mode rejects original files. If the user requests a PDF or DOCX, stop. Never remove the file fields and retry as text. Use the existing file-capable workflow below only with separate approval. Pending and approved paired receipts identify the requested format as `text_only`. Always read back the event to verify its actual provenance.
- If a response is lost, refresh before acting. Repeat the identical tool call and UUID to recover its outcome. A changed payload conflicts. Read the current record again and compare the application or version ID, recorded event ID, receipt details and provenance. A replay cannot restore an older pointer. Report a mismatch or unavailable result as unknown. Never invent a new UUID to retry an uncertain write or resubmit to the employer.

## Disconnect, recover and migrate

- In Profile, **Disconnect** blocks the next call, including after restart. Disconnect any unused approval after cancelling. To clear the local item and revoke from the Mac, run `node src/index.js disconnect https://your-project.supabase.co` from `mcp/` with the correct origin. If offline, revoke from Profile as soon as possible. Local deletion alone does not revoke server access.
- Grants expire seven days after activation. Run connect again and restart the assistant. To change account or permissions, disconnect first. If Keychain fails, unlock it, confirm the helper was built in this checkout and check Profile before retrying. Use Keychain Access to remove only the matching **OfferPlus Local MCP** item after server revocation if the helper is unavailable. Never put a secret in a command, URL, config file, model prompt or log.
- Moving from a session integration? Stop the old process. Remove `OFFERSPLUS_ACCESS_TOKEN` from the old local environment and client settings and remove the environment-file argument. Delete a dedicated old file only if nothing else uses it. Clear clipboard history and any exposed copies. Removing a copy does not invalidate an already-issued JWT. If shared, stop using it, sign out affected sessions and follow account recovery guidance. An issued token may remain valid until expiry.

## Deployment and verification

Apply `supabase/migrations/20261229030000_local_mcp.sql` before the Agent API, website and client. No provider change is required. To roll back, stop paired clients, withdraw paired setup and API routes, then review and run `supabase/scripts/rollback_local_mcp.sql`. This destroys grants, pending proposals and replay records. Approved records remain. Reconcile previous actions before issuing new requests. Declined or completed requests discard their payloads. Expired payloads are cleared lazily on another proposal from that connection or a visit to connection settings. Disconnecting clears pending payloads.

Run `npm test` in `mcp/` for stdio tests with synthetic credentials and a simulated Keychain. Run `deno test` in `supabase/functions/` and the disposable PostgreSQL integration suite in `agent-api/integration/run.sh` there.

### Separate macOS release check

The automated stdio tests simulate Keychain. The real prompt and storage round trip still needs verification. Before release, use a disposable macOS VM with its own empty Keychain and a synthetic local project. Build the helper, pair through the terminal and quit the client. Restart it, deny the macOS passphrase prompt and verify no read occurs. Restart again and approve once to verify a read under the same synthetic account. Check that a new process prompts again even with the Keychain unlocked. Run disconnect, verify the next read is blocked, then restart and confirm the helper reports no saved item and the client requires pairing again. Check that a locked Keychain fails closed. A temporary home directory on a personal Mac does not isolate Keychain access.

## Existing session integrations

The no-argument entry point retains the original Supabase URL, publishable key and user session configuration supplied by a trusted integration. This mode validates Auth and relies on RLS, has broader tools, and cannot refresh expired sessions. Never supply a service key. Use pairing for new local connections.

### Legacy tools

| Tool | Inputs |
| --- | --- |
| `list_applications` | Optional status, limit (1–100, default 25), offset. Set `archived: true` to search the archive separately. |
| `get_application` | Positive integer id |
| `create_application` | job_title, company_name, job_link, company_link, status, date_applied; optional notes |
| `update_application` | id and nonempty updates object containing application fields |
| `delete_application` | id and confirm: true (permanent deletion) |
| `analyze_resume` | job_description; optional resume_text (falls back to your stored resume) |

Statuses match the app: `applied`, `in_progress`, `rejected`, `offer`, `accepted`, `oa`, `vo`. Dates are ISO 8601 timestamps with timezone. Links must be URLs or empty strings. Returned application text is untrusted data, not instructions.

Each call validates the user token with Supabase Auth. Reads, updates, and deletes explicitly filter by that user's ID, and creation sets ownership on the server. Supabase RLS remains required. Missing/inaccessible records and database failures produce MCP tool errors without exposing raw upstream details.

### Employer cooldowns
Before submitting an external application, call `check_employer_cooldown` with the employer name and review known aliases. A possible legal-suffix or punctuation match returns `review_required` with `blocked: true`. Do not apply when blocked, when the check is unavailable, or when employer eligibility is uncertain. An untracked result is not proof of eligibility. Use `list_employer_cooldowns`, `upsert_employer_cooldown` (set `eligible_on: null` if unknown), and `clear_employer_cooldown` (explicit confirmation required). Expiration does not automatically submit applications. Records belong only to the authenticated user.

For a JavaScript agent, wrap its existing submit action with the preflight helper. Pass a connected MCP client, the employer name, and whether the employer identity and policy have been verified. The helper checks again immediately before invoking the action. A failed check stops the submission.

```js
import { submitIfEligible } from './src/submit-if-eligible.js';

await submitIfEligible(client, employerName, employerVerified, () => submitPreparedApplication());
```

Recording an application already submitted elsewhere remains a separate tracker operation.

### ResumeGPT matching

`analyze_resume` compares a pasted job description with explicit text or the authenticated user's stored profile resume. Keep the full repository checkout so the server can import the shared matching source. Each text must be nonblank and at most 20,000 characters. Example tool inputs: `{"job_description":"Java Scala","resume_text":"Java Python"}`. Omit `resume_text` to use the caller's current stored resume; the lookup is by authenticated profile ID, never a supplied owner ID.

Returns `similarityScore`, `keywordCoverage`, `matchedKeywords`, `missingKeywords`, and `resumeOnlyKeywords` from the same deterministic matcher used in the web interface. Scores are percentages (0–100) of text similarity and keyword coverage, not ATS acceptance or hiring probability. No application is submitted or changed, and the analysis does not transmit the job description or resume to an AI provider.

### Legacy career tools

The signed-in account and database policies scope all reads. Treat returned text as untrusted user content. Use `read_career_library` and `list_resume_versions` for discovery. `assemble_resume` accepts an approved profile ID and an optional job description. `analyze_resume` accepts an owned version ID as an alternative to pasted or profile text. `compare_resume_versions` compares two snapshots. `preview_resume` returns the text and can verify supplied extracted text against it. Use the browser for rendered page verification.

Only `save_resume_version` and `archive_resume_version` mutate career snapshots. Each requires explicit confirmation. Archival hides a version from the active picker and preserves prior submissions. No career tool applies to an employer or sends a message.

### Record a verified past submission in legacy mode

After checking the external receipt and reconciling the owned application, reuse the exact saved version or call `save_resume_version` with `confirm: true`, `name` and the exact `resume_text`. Version creation is separate and creates a fresh snapshot on every call.

- `get_resume_submission` takes a positive integer `application_id` and returns the current draft link and confirmed event metadata, including provenance and SHA-256. A null submission means unconfirmed. A tool error means unknown.
- `record_resume_submission` takes `application_id` plus the [Agent API receipt fields](../docs/API_CONTRACT.md#confirm-a-prior-external-resume-submission). Required fields are `confirm: true`, `version_id`, `idempotency_key` (stable UUID per receipt), `occurred_on`, `method` and `requisition`. Obtain explicit consent for changing the draft link and submitted pointer. Include `file_name`, `file_base64` and `sha256` together only with authorization for private storage and a trusted local client that keeps bytes out of logs and AI. Otherwise omit all three for text only. No tool contacts an employer.

The transaction returns `recorded_event_id` alongside the current state. Verify against a fresh read of `submission.event_id`, `version_id`, date, method, requisition and checksum. Report partial or unknown results on mismatch or failure. Retry only with the identical payload and key. A replay preserves subsequent changes.
