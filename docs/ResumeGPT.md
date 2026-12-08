# ResumeGPT in OfferPlus

ResumeGPT is an authenticated workspace at `/resumegpt`. It replaces the legacy standalone resume matcher with reusable OfferPlus analysis, storage and application links.

## How to use it

1. Sign in, open ResumeGPT from the navigation, and use your existing extracted profile resume, paste text, or select a saved resume version. Upload PDF or DOCX through the existing profile/JobGPT workflow to extract text. Legacy `.doc` and image-only scans require conversion or OCR before extraction.
2. Paste a job description, then run lexical analysis. A term-frequency cosine score measures text similarity (0–100); unique keyword coverage measures the share of distinct description terms also found in the resume. Neither score estimates hiring probability or ATS acceptance. Review existing and missing terms; missing words are not proof of missing skills.
3. Add several job descriptions to compare them with the same resume. Identical scores preserve input order.
4. Save a named immutable text snapshot and link it to an existing application. Editing text creates a new version, and deletion removes associations but preserves applications.
5. Optionally request tailoring or semantic analysis. These actions send the selected resume and job text to OpenAI after the disclosed user action. Tailoring provides evidence-backed advice and does not rewrite or submit your resume. Semantic comparison reports embedding cosine in the range −1 to 1, separate from keyword scores. No embeddings are stored.

Each resume or job description is limited to 20,000 characters. Lexical matching runs locally without an AI service. Results are not persisted until you create a version or link it to an application.

## Agents

Authenticated Agent API clients can use `POST /resume/analyze` with `job_description` and optional `resume_text`. The MCP server exposes `analyze_resume` with the same fields and semantics. Omitting the resume uses the authenticated user's extracted profile text. See [API contract](../API_CONTRACT.md) and [MCP guide](../mcp/README.md).

## Deployment

The changes target `develop`. Apply `20261207190000_resume_versions.sql` via the existing Supabase migration process. Configure the server-side `OPENAI_API_KEY` in the Supabase project (never expose it to the browser), then deploy `resume-semantic` and `resume-tailor` using the project's existing Supabase deployment mechanism. The UI remains usable without those optional functions configured. The existing frontend deployment must include source files outside the frontend root because the matcher is shared with the Edge Functions and MCP. The root Dockerfile copies this module explicitly.

Verify the new route, authenticated lexical comparison, stored versions and links, AI functions using synthetic input, and Agent API/MCP before releasing to users. Never run tests against real resumes or live applicant records.

See [legacy audit](resumegpt-legacy-audit.md) for the migration scope and remaining retirement gates. Vector database notebooks were experimental: a pgvector index is deferred until a corpus search feature needs it. Old contact/entity/section extraction scripts and trend experiments are not imported. Do not delete the legacy repo until the maintained feature set and remaining legacy functionality have been reviewed, the new deployment has passed, and a recoverable history backup is verified.
