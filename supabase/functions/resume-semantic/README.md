# Optional ResumeGPT semantic comparison

`POST /functions/v1/resume-semantic` accepts a signed-in user's Supabase access token and a JSON body containing `resumeText`, `jobDescription`, and `consent: true`. Each nonempty input may contain up to 20,000 UTF-16 code units. The provider may reject unusually token-dense or lengthy text; a smaller excerpt can be retried.

The function sends only the two input texts in one OpenAI embedding request using the same fixed `text-embedding-3-small` model. It returns `{ score, model }`, where `score` is the raw cosine similarity in the interval [-1, 1]. It does not return or persist embeddings, change lexical scores, or estimate a hiring probability. The request is optional and the web UI discloses provider sharing before the user initiates it.

Set `OPENAI_API_KEY` as a Supabase function secret through the existing deployment environment; no provider key belongs in the frontend. Deploy this function along with the other Edge Functions. Without that secret, semantic requests return an unavailable response and local lexical matching continues to work. Unit tests use a fake provider and do not send any actual text to OpenAI.

A vector database is unnecessary for comparing a single resume and job description. Add pgvector only for a future owner-scoped corpus retrieval use case that requires persisted similarity search, rather than retaining sensitive resume-derived vectors unnecessarily.
