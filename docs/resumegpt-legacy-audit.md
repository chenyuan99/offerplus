# ResumeGPT migration audit

Source: [`chenyuan99/resumeGPT`](https://github.com/chenyuan99/resumeGPT), local source snapshot `01cb4f6` (December 27, 2024). The remote master inspected during migration also includes `dcfb3c6` (January 4, 2026; workflow Python version update). This audit is a static review; the legacy Python environment and notebook cells were not executed.

## Implemented behavior and migration targets

| Legacy source | Observed behavior | OfferPlus migration target |
| --- | --- | --- |
| `cosine.py` | Reads one DOCX resume and a directory of job descriptions, uses CountVectorizer count vectors and cosine similarity, expresses the result as 0–100 rounded to two decimals, and returns the three highest-scoring jobs. | Reusable deterministic text matching, optional ranking of multiple job descriptions, and a transparent similarity score. Use synthetic text rather than the bundled employer documents. |
| `pdf-to-text.py`, `pdf-to-csv.py`, `Resume-Survivor-Demo-6.19.ipynb` | Offline extraction of PDF text, contact fields, education/experience/project sections, and skills using token and noun-phrase lookup; custom trained NER for additional entities. Scripts assume local hard-coded paths and write CSV at module execution. | Reuse OfferPlus's PDF/DOCX text extractor; implement explainable keyword analysis. Structured extraction and bulk CSV export are separate follow-ups if those offline features are still needed. Do not log or export users' private resume text by default. |
| `hello/views.py`, `hello/templates/main/resumematch.html` | The Django route renders a form but does not wire the similarity script or file-processing workflow to it. | Protected ResumeGPT route with real matching controls, existing authentication and resume infrastructure. |
| `README.md` demo list | Describes job-description keywords, missing resume keywords, suggested changes, trending keywords and trending concepts. Keyword extraction exists in the offline scripts; a job-vs-resume gap report, suggestions and aggregate trends are not implemented as a working product flow. | Job-specific keyword coverage and evidence-based suggestions in the new module; aggregate market trends require a defined corpus and should remain a later feature rather than synthetic results. |
| `ResumeSurvivor Demo (In Progress).ipynb` | Dataset/setup experiment, including Google Colab access. | Preserve as research history only. |
| `code_03_XX Milvus database operations.ipynb`, `code_04_XX Using Vector DB as LLM Cache.ipynb`, `code_06_XX RAG With Milvus.ipynb` | Demonstrations of vector database operations, semantic search, model-response caching and retrieval-augmented generation; not wired to the Django application. | Semantic search/embedding features may be implemented on OfferPlus's existing architecture. No need to migrate Milvus or the example notebooks into production. |
| Django homepage, login, registration, contact/about and generic sample models | Site scaffolding; not unique resume-matching functionality. | Reuse OfferPlus's existing application shell and authentication. |

## Tests and useful regression cases

- `hello/tests.py::SimpleTest.test_details`: the only substantive legacy automated test, asserting that the anonymous homepage view returns HTTP 200. OfferPlus already has landing-page and signed-out navbar rendering tests (`frontend/src/test/Landing.test.tsx`, `Navbar.test.tsx`). Preserve the intent with a ResumeGPT route/navigation smoke test; no Django test dependencies are needed.
- `sitemap/tests.py`: placeholder with no tests. All five notebooks contain exploratory code but no `assert` or `test_*` definitions. There is no tested legacy match score to copy as a fixture.
- Port the behavior of `cosine.py` as synthetic regression cases: identical nonempty documents score 100; disjoint tokens score 0; term frequency affects the score (for example, `python python sql` vs `python sql sql` = 80); case and surrounding punctuation are normalized; multiple jobs sort descending with a documented deterministic tie rule and optional top-three selection. If the new algorithm deliberately differs, document the new scoring method and test its boundaries rather than asserting legacy numerical parity.
- Keyword coverage cases: duplicate occurrences do not inflate coverage; preserve meaningful multiword terms; respect token boundaries (e.g. `Java` must not match `JavaScript`); separate matched and missing skills; reject or clearly handle empty, excessively large and invalid inputs.
- UI and service cases: show results for valid pasted or extracted resume text, retain errors without stale results, reuse authorized resume data, avoid unintended writes, and make clear that scores measure text similarity rather than hiring probability or ATS acceptance. Test the new user-facing workflow and application/agent boundaries with synthetic resumes.
- For semantic or AI-assisted matching, mock model responses in automated tests; verify unavailable-provider handling, distinction between lexical and semantic scores, and suggestions that do not invent candidate experience. No network or live resume data is needed to test these invariants.

## Assets and repository retirement

Do not copy notebook outputs, employer job-description files, the Forkaia dataset or linked datasets, the old skills dictionary, or the custom spaCy model/tokenizer/vocabulary without a provenance and license review. The original repository has no declared license according to its GitHub repository metadata. Pure matching behavior can be cleanly reimplemented with synthetic fixtures, without carrying personal information or unclear asset rights into OfferPlus.

Before deleting the original repository:

1. Check the implemented migration against the table above, including any offline functionality the maintainer wishes to preserve and any explicitly accepted exclusions. Treat incomplete legacy experiments separately from working feature parity.
2. Merge the tested OfferPlus changes, verify the latest-commit SonarCloud gate and production deployment, and exercise matching with synthetic PDF/DOCX or pasted text and the agent interface where applicable.
3. Preserve source history and a restorable backup (including branches/tags and any needed issue/release metadata). Confirm the backup is recoverable and record its location; a source snapshot is not a full Git history backup.
4. Add a migration notice to the original repository with the new OfferPlus path and verify it resolves. Deletion is irreversible; perform it only after the parity, backup and deployment gates have been verified and the maintainer confirms the retirement.
