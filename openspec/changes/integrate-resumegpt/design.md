# Design

## Context
OfferPlus owns authentication, resume extraction and application tracking. The legacy project uses count-vector cosine matching and isolated extraction/RAG prototypes; see docs/resumegpt-legacy-audit.md. Work on the verified remote develop tree to preserve cooldowns and other current functionality.

## Goals / Non-Goals
Consolidate usable matching and guidance; keep resume ownership, privacy and existing app functionality. Do not copy undocumented or licensed data/models, revive Django, invent aggregate trends, or publish a resume automatically. Do not remove the original repo until parity, deployment and recoverable history have been verified.

## Decisions
- Shared pure TypeScript lexical scorer for web, Deno and native Node TypeScript MCP. Unicode token normalization preserves meaningful C++, C#, .NET and dotted names, excludes common stopwords, and measures term-frequency cosine plus distinct keyword coverage. Ranking uses the same engine. This evolves the legacy CountVectorizer behavior, not byte-exact score parity for all text.
- Resume workspace accepts pasted text and existing profile extraction, using user-scoped identity and reset behavior. PDF/DOCX upload remains through the existing profile workflow. No public file upload is introduced.
- Named immutable text snapshots and separate application links with optional scores, using RLS and composite owner foreign keys. No existing application shape changes or raw job-description copy. Deleting a saved version removes links, not application rows.
- AI tailoring and embedding comparison require explicit user action and server-side provider configuration. Exact evidence excerpts and allowlisted suggestion actions prevent unsupported experience from becoming advice. No embeddings stored; one-to-one cosine does not benefit from pgvector indexing, which can be introduced if corpus retrieval becomes necessary.
- Agent API accepts explicit text or falls back to the authenticated user's profile. No resume text in logs. MCP uses the same scorer and owner scope without a separate API dependency.
- Port the legacy anonymous entrypoint smoke test intent and ranked cosine behavior through synthetic tests. Duvet annotations link normative requirements to source and tests.

## Risks / Trade-offs
- New edge functions require deployment and server-side OpenAI configuration; lexical matching is available independently. Verify live provider behavior with synthetic text before rollout.
- Existing profile upload/storage is a legacy path; this feature does not add a new shared upload path. Before retirement, verify imported/extracted PDF and DOCX paths against a deployed environment and decide whether offline contact/entity extraction and market trends are needed.
- Resume versions migration must pass real Postgres isolation tests before deployment. Remote CI and Sonar gate are necessary before merge. No production user data is used by tests.

## Migration Plan
Apply the idempotent migration through existing develop deployment, deploy new edge functions, then release the frontend. Roll back the frontend and disable the optional endpoints if needed; retain saved user data. Verify parity and Git history backup, publish a migration notice, and only then retire ResumeGPT.
