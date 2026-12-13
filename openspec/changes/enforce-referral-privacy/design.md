## Context

The manager has no deployed tables or import UI. Tests need real boundaries without making a private dataset a build input.

## Goals / Non-Goals

Catch leaks before push, test browser behavior and enforce ownership in PostgreSQL. Do not publish, auto-sync, or install hooks in a developer's checkout.

## Decisions

- Use disposable Git remotes for failure cases. Run the trusted scanner offline with per-line references outside the checkout. Public CI uses synthetic probes only.
- Exercise a standalone importer in a browser and run the SQL contract against a disposable database. Keep it outside automatic migrations until rollout. At rollout point the same tests at the migration and wired UI.
- Require owner-scoped identifiers and composite foreign keys for linked requests. Avoid privileged data access in the importer.

## Risks / Trade-offs

- Incomplete history and opaque files require private review. A local hook can be bypassed. Enforce a trusted private publishing path separately.
- Tests cannot certify a live deployment before integration or find unknown copies in forks.
