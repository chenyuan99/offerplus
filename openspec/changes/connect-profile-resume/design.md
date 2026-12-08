## Context

The existing profile stores `resume_text` and `resume_text_updated_at`. ResumeGPT already preloads it and stores independent versions.

## Decisions

Use an owner-scoped service and explicit save controls. Make local plain-text, Markdown and DOCX import editable before save; do not upload the imported document or send it to AI. Preserve existing file upload behavior and explain that document content is separate from matching text. Keep matching text bounded by the shared 20,000-character limit. Do not silently overwrite a workspace draft on delayed loading or account changes.

## Follow-up direction

OpenResume's browser-first import/review suggests PDF.js for lazy-loaded PDF text extraction in a worker. DOCX uses a Rust/WebAssembly ZIP and XML reader in a dedicated browser worker, loaded only when needed. Validate parsing quality, bundle size, memory and privacy before adoption. RenderCV separates CV content from layout: consider a structured resume model and a lazy-loaded Typst WebAssembly worker for compile/preview/export. Existing lexical matching already runs locally; only benchmark a Rust/WASM port for large batch ranking if it demonstrates an improvement including initialization and serialization overhead. OpenAI credentials and optional AI calls remain server-side.
