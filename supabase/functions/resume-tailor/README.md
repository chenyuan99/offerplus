# Resume tailoring

Authenticated POST `resume-tailor`: provide `resumeText`, `jobDescription` and `consent: true`. Both texts are limited to 20,000 characters, with a 256 KiB body limit. Explicit user consent is required before transmitting personal data to OpenAI. The server-side `OPENAI_API_KEY` secret is optional for ordinary lexical analysis and required only when calling the AI endpoints.

The endpoint requests structured suggestions from `gpt-4o-mini` and accepts at most five valid, distinct suggestion objects: `{action: "highlight" | "reorder" | "clarify", evidence, requirement}`. Both excerpts must be exact, nonblank substrings of their corresponding source texts and at most 400 characters each. This prevents invented quotes; whether the excerpts are relevant to each other is a model judgment, not a verified fact. No automatic resume edits, raw text logs, or local persistence are performed.

Tests use an injected fake provider and authentication function; no provider keys or requests are necessary.

```sh
deno test supabase/functions/resume-tailor/handler.test.ts
```
