## Context

The manager has no deployed tables or import UI. Tests need real boundaries without making a private dataset a build input.

The current staged check reads entire changed blobs. The push hook checks each ref against its previous tip and defaults to all reachable objects for a new ref unless given a privately reviewed ancestor. Ancestry alone does not establish destination visibility.

## Goals / Non-Goals

Catch leaks before push, test browser behavior and enforce ownership in PostgreSQL. Do not publish, auto-sync, or install hooks in a developer's checkout.

## Decisions

- Use disposable Git remotes for failure cases. Run the trusted scanner offline with per-line references outside the checkout. Public CI uses synthetic probes only.
- Compare occurrences in context. A new copy or a match formed across an edit counts even if the value exists elsewhere. Unchanged context and pure removals do not count. For merges, distinguish inherited occurrences from new resolutions and check newly reachable parent commits independently.
- Verify the destination and audience for the whole update using current, complete evidence. A missing old tip proves only that a ref is new. A local tracking ref, another remote or a narrower audience cannot establish shared history. Block uncertain comparisons and failed scans until the evidence or scanner is restored.
- Preserve private reference validation, normalized and encoded matching, export and labelled record checks, redaction and manual review for opaque or unsupported material. Keep the public range and icon rules, explicit repository audit and artifact checks independent.
- Exercise a standalone importer in a browser and run the SQL contract against a disposable database. Keep it outside automatic migrations until rollout. At rollout point the same tests at the migration and wired UI.
- Require owner-scoped identifiers and composite foreign keys for linked requests. Avoid privileged data access in the importer.

## Risks / Trade-offs

- Incomplete history and opaque files require private review. A local hook can be bypassed. Enforce a trusted private publishing path separately.
- Tests cannot certify a live deployment before integration or find unknown copies in forks.
