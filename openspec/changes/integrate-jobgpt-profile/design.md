## Context

ResumeGPT and Profile persist canonical text in `profiles.resume_text` under owner-scoped RLS. The ResumeGPT Edge Functions use authenticated requests, bounded payloads and a server-only OpenAI secret.

## Decisions

Use the shared profile service and mount a fresh JobGPT workspace per authenticated user. Display availability and length; the resume is opt-in, never uploaded again or sent during page load. The user explicitly consents to sending the prompt and selected resume when generating. Link to the local DOCX/WASM importer in Profile.

Use a fixed server-approved, production-tested model (gpt-4o-mini) with mode-specific system instructions. Send user input as data, not arbitrary system instructions. Bound input and output, use the existing provider timeout and sanitized errors; do not log prompts, resume contents, keys or provider responses. Do not retry automatically on rate limiting. Keep the existing three modes and response/prompt display. Use the Supabase session JWT and provider credentials from the existing Edge secret.
