## Context

Applications have status snapshots in application_events. A resume_events submission can independently have an outcome.

## Goals / Non-Goals

Keep archived roles addressable by ID and preserve soft deletion, historical reports and duplicate detection. Do not infer replies from free text.

## Decisions

Use a stable PostgREST computed field evaluated on reads under caller permissions. Compare UTC dates by adding three months to the application date, clamping to the end of the destination month. This avoids a scheduler and automatically reflects late status changes and confirmed outcomes. Check both sides of audit entries for earlier progress, including transitions back to Applied. A restore writes a permanent exemption on that row through the existing owner policy and audit trigger.

## Risks / Trade-offs

History lookups add work for older Applied rows. Both history tables have indexes for application lookups. Lists refresh on load and focus. Older clients that omit the filter see all live rows.

## Migration Plan

Deploy the additive migration first. Roll back clients before removing the computed field and retain restoration preferences.
