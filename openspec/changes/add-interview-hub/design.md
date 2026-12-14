## Context

A public practice flow needs a clear boundary between exercises and a user's job search.

## Goals / Non-Goals

Support anonymous study and opt-in feedback. No automatic import, company interview reports, answer persistence or account sync.

## Decisions

- Bundle only the reviewed JSON catalog. Check a canonical digest for every record before bundling and validate schema and privacy in CI.
- Use the same data for static HTML, navigation and local filtering. Keep an equivalent JavaScript path for browsers without WASM.
- Restrict tracker links to a general study track. Device progress is shared within a browser profile. Clear drafts on account and exercise changes.
- Send only the public question and current draft with coaching instructions through the existing Edge Function after consent.

## Risks / Trade-offs

Fingerprint checks detect edits but cannot replace human review. Preview each change using synthetic inputs. Keep answer drafts out of URLs and storage. A rollback removes public routes without a data migration.
