## Context

The Chrome panel already identifies the posting and verifies an expiring account grant. Profile JSON includes structured jobs and education that the web importer does not persist.

## Goals / Non-Goals

Reuse that format locally. Leave authentication, sensitive questions, uploads, custom widgets, step changes and submission to the applicant.

## Decisions

- Read only allowlisted strings from a user-selected file in panel memory. Never send answers to OfferPlus. Recheck the active listing and server grant before each operation.
- Inspect one recognized top-level application form in the isolated world. Keep the original controls and values there for short-lived comparison. Send existing mapped employment and education text only to the panel for local comparison and discard it when constructing proposals. Only approved edits cross into the isolated script.
- Match exact field identifiers and labels. Require explicit row indices. For existing entries, require a unique matching company or school and agreement on the remaining mapped answers. Leave conflicts and potentially displaced blank peers manual. Never create rows. Refuse uncertain forms and stale edits. Check validity without triggering validation or submission.

## Risks / Trade-offs

A site may react to input events, including rerendering or autosaving. Stop on changed controls, report partial progress and ask the applicant to check the page. A site can still reject values later. Unsupported layouts need manual entry.
