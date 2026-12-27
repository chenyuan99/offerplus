---
name: offerplus-application-tracker
description: Maintain OfferPlus application records, verify application history and employer cooldowns, and link resume versions. Use for recording submitted applications, updating statuses, reviewing duplicates, or checking eligibility before a user-authorized application.
---

# OfferPlus application tracker

<!--
//= openspec/changes/publish-agent-skills/specs/public-agent-skills/spec.md#requirement-private-configuration
//# Public skills SHALL use caller-authorized connections and contain no personal resume data, private system dependencies, fixed deployment identifiers, or credentials.
-->

Use a user-configured authenticated OfferPlus MCP connection or Agent API. Consult `mcp/README.md` and `docs/API_CONTRACT.md` in the public OfferPlus repository for tool inputs. Use credentials from the connector or a locally configured secret store; never ask the user to paste a token into chat, print it, commit it, or place it in a URL. Never use a service-role credential. If no authorized connection is available, stop and ask the user to configure one securely.

## Review before writing

- Use `list_applications` / `get_application` or GET requests to the configured Agent API. Search by employer, title and requisition ID or job URL. Check the archive separately with `archived=true` before treating a late reply as a new application. Confirm exact identity; similar company names alone are not sufficient.
- Read existing notes and status. Use the connector's documented status values; do not manufacture dates, contacts, employer identity or application outcomes.
- Prepare a concise proposed diff with record ID, evidence, old status and new status. Ask the user to resolve ambiguous or contradictory evidence; don't guess or update the most recent record merely because it shares a company.
- Write only requested changes with `create_application` or `update_application` (or corresponding POST/PATCH requests). Preserve unrelated fields and notes. Re-read the updated records to verify results. Never silently delete records.

## Submission and cooldowns

<!--
//= openspec/changes/publish-agent-skills/specs/public-agent-skills/spec.md#requirement-verified-application-records
//# The tracker and email skills SHALL require verified application identity and evidence before writing, and SHALL distinguish tracking from external submission.
-->

- Tracking an existing submission does not submit a new application. Do not apply to employers or send messages without separate user authorization.
- If separately authorized to submit, use `check_employer_cooldown` or GET `/cooldowns/eligibility?company=...` immediately before submission. Stop on blocked, failed, uncertain, or review-required results. An untracked result does not prove eligibility; verify the employer and relevant policy. Never submit automatically when a cooldown expires.
- Record an application only when submission is confirmed. Link the exact resume text version in ResumeGPT and retain the exact sent artifact privately when available (see the resume workflow). If no response confirms a submission, mark the outcome unknown outside the confirmed tracker, and report what needs review.
- Report verified changes, skipped duplicates, unresolved matches and missing provenance. Use only the minimum application details in the report.
