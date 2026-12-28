# ResumeGPT in OfferPlus

ResumeGPT is an authenticated workspace at `/resumegpt`. It replaces the legacy standalone resume matcher with reusable OfferPlus analysis, storage and application links.

## How to use it

1. Open ResumeGPT and use your profile resume, paste text or load a saved version. **Import resume** reads DOCX, TXT and Markdown locally. Review the preview, then cancel or replace the draft. Saving to Profile or creating a version is a separate action.
2. Paste a job description and choose **Analyze match**. Text similarity measures term-frequency cosine similarity. Coverage counts distinct job keywords present in the resume. The matcher recognizes Spring Boot as one phrase, groups labeled required and preferred terms and ignores common benefits and equal opportunity boilerplate. Scores do not estimate hiring probability or ATS acceptance.
3. Add several job descriptions to compare them with the same resume. Identical scores preserve input order.
4. Save a named immutable text snapshot and link it to an existing application. Editing text creates a new version, and deletion removes associations but preserves applications.
5. Optionally request tailoring or semantic analysis. These actions send the selected resume and job text to OpenAI after the disclosed user action. Tailoring provides evidence-backed advice and does not rewrite or submit your resume. Semantic comparison reports embedding cosine in the range −1 to 1, separate from keyword scores. No embeddings are stored.

Each resume or job description is limited to 20,000 characters. Lexical matching runs locally without an AI service. Results are not persisted until you create a version or link it to an application.

## Working from a saved job or application

Use **Choose job** to search applications and saved jobs by company or role. **Switch job** lets you keep edits, review and save them, or discard them. Kept edits live in memory for this account until you leave or reload ResumeGPT. Freeform descriptions are temporary.

**Compare versions** shows changes between two saved snapshots or a snapshot and the editable draft. The original defaults to the confirmed submission when available. Review linked drafts and confirmed submissions separately. Restoring a copy leaves the description, saved snapshots and submission record intact.

Choose **Open in ResumeGPT** on a saved job or **ResumeGPT** on a dashboard row. Paste the description once and save it explicitly. The Chrome extension still sends only listing metadata. Saving a bookmark draft leaves the application tracker unchanged. When the extension records an application, ResumeGPT uses the bookmark context until you save an application description.

With a description entered, **Use recommended version** loads the highest positive local text-similarity match from your saved versions. Equal scores keep the first result in the newest-first list. Selection replaces the editable text. Save edits as a named version first if you want to keep them. Recommendations do not update the profile or confirm a submission.

- On a bookmark, save the description and selected version together.
- On an application, save the description and use **Link selected version** to keep a draft and optional comparison scores. Choose **Confirm I submitted this version** only after an actual submission. Confirmation records one user-reported text version per application. No document is sent.
- Expand **Submitted resume** on the dashboard to inspect that confirmed text and open it in JobGPT. A later draft link leaves confirmation intact. Clear or replace confirmation before deleting the version. Web and iOS show text-only provenance or let you save the confirmed original after a checksum check.
- **Continue in JobGPT** opens the selected version. From the dashboard, JobGPT prefers a confirmed submission, then a linked draft, then the profile resume. ResumeGPT still opens the draft first. Edit, clear or exclude the background in JobGPT. Profile text requires explicit opt-in. Review the job and prompt before consenting to send them with the edited background to OpenAI.

### Integration points

The shared `OpportunityRoute` loads owner-scoped context for tools registered in its static map. Use `opportunityHref` to pass either `applicationId` or `savedJobId`, plus an optional `versionId`. Keep descriptions and resume text out of URLs. A missing or inaccessible record stops the handoff. Standalone routes keep their existing profile workflow.

## Agents

Authenticated Agent API clients can use `POST /resume/analyze` with `job_description` and optional `resume_text`. The MCP server exposes `analyze_resume` with the same fields and semantics. Omitting the resume uses the authenticated user's extracted profile text. See [API contract](API_CONTRACT.md) and [MCP guide](../mcp/README.md).

## Deployment

For opportunity integration, apply `20261224010000_resume_opportunities.sql` after the resume versions and Chrome extension migrations. Deploy the updated `jobgpt-prompt` function before the web app. Dashboard reads use the new confirmation relationship. For rollback, revert the web app first and retain the owner-scoped tables.

The changes target `develop`. Apply `20261207190000_resume_versions.sql` via the existing Supabase migration process. Configure the server-side `OPENAI_API_KEY` in the Supabase project (never expose it to the browser), then deploy `resume-semantic` and `resume-tailor` using the project's existing Supabase deployment mechanism. The UI remains usable without those optional functions configured. The existing frontend deployment must include source files outside the frontend root because the matcher is shared with the Edge Functions and MCP. The root Dockerfile copies this module explicitly.

Verify the new route, authenticated lexical comparison, stored versions and links, AI functions using synthetic input, and Agent API/MCP before releasing to users. Never run tests against real resumes or live applicant records.

See [legacy audit](resumegpt-legacy-audit.md) for the migration scope and remaining retirement gates. Vector database notebooks were experimental: a pgvector index is deferred until a corpus search feature needs it. Old contact/entity/section extraction scripts and trend experiments are not imported. Do not delete the legacy repo until the maintained feature set and remaining legacy functionality have been reviewed, the new deployment has passed, and a recoverable history backup is verified.

## Career library and evidence

In **Career library and requirement evidence**, review lines from the current draft or open a schema 1 JSON library. Supply an employer or project, exclude personal contact lines and check the category, original wording, approved wording, skill tags and verified impact before adding items. The importer skips repeated source text at the same organization. Concurrent library edits require a reload. The portable file contains private data.

Select and order approved items under **Role profiles**, assemble a preview and edit it before using it as your draft. Saving a version freezes the text. Analyzing a job shows draft evidence, approved alternatives and unanswered questions. Review an addition before accepting it. Undo is available until the draft or job changes.

## Output and history

**Preview and export** breaks sections on blank lines and uses a one- or two-page target. The browser generates both files, reads them back and checks content before enabling downloads. PDF pagination uses embedded fonts. The DOCX uses explicit breaks but final layout can vary by viewer and installed fonts. Unsupported glyphs stop verification.

For an application open **Submission history and exports**. Recording a past event captures current description text and a named version. If the final document differed, attach the exact PDF or DOCX up to 5 MB. Files are stored in a private PostgreSQL bytea column with a generated SHA-256 checksum, checked again on retrieval. No record sends an application. After migration `20261227000000_confirm_resume_submissions.sql`, confirming a version reuses the most recent matching employer event, excluding recruiter reviews. Only a version without employer history gets a text-only snapshot on confirmation. Correct its date if needed. Deleting the confirmed event clears the pointer. Older ambiguous histories remain intact without an inferred file link. Legacy confirmations have an unknown date and no reconstructed job description. Clearing a current confirmation keeps the timeline. To remove an event and its file use **Correct or remove**.

Confirm outcomes on individual employer events, including email updates you reviewed. Dashboard counts are descriptive and use confirmed events as the denominator. One application can have more than one event.

## Entry points

- Job Postings and the connected Chrome side panel let you review a description before opening ResumeGPT. Leaving it blank preserves existing context. Review employer cooldowns and historical filings separately from skills.
- Add Application can link a version or open tailoring. Dashboard keeps general practice alongside interview preparation from confirmed evidence. JobGPT includes dedicated writing tasks.
- Referrals lets you choose a role and version per request. Saving an association, recording prior sharing and preparing a message are independent. JobGPT receives only the reviewed prompt in the interview and referral flows.

Apply migration `20261224050000_career_workflows.sql` before deploying the web and agent-api changes. Reconnect the extension for the additional description permission. Test with synthetic data only.

## Work with RenderCV YAML

1. Choose **Import RenderCV YAML** and open a UTF-8 `.yaml` or `.yml` file. Try the [short example](../backend/rendercv/fixtures/simple.yaml) or [styled example](../backend/rendercv/fixtures/rich.yml). Review the matching text locally. **Validate and replace draft** sends the file to the OfferPlus renderer and replaces the draft only on success.
2. Edit a name, position or bullet in **Résumé fields**. Use **YAML source** for all fields, including custom sections, numeric years, multiline text, design, locale and settings. Select **Validate changes**. Text matching uses section headings and résumé content. The profile stays unchanged.
3. Under **Saved versions**, enter a new name and choose **Save RenderCV version**. Save before making edits if you want both copies. **Compare versions** shows text differences and offers YAML comparison between native versions. Restore an older version as a draft to make a copy.
4. Load the desired version and open **Preview and export** (under submission history for applications). **Download YAML** returns that snapshot's bytes for reuse in Swelist. **Generate RenderCV PDF** uses the saved source. Choose **Use RenderCV PDF for history** only if it is the actual file shared. Download the recorded original to retrieve exact submitted bytes. Regeneration can change the date or metadata. Existing PDF and DOCX tools are available under **Plain text layout**.

For reproducible dates, include the following at the top level.

```yaml
settings:
  current_date: '2026-01-15'
```

The editor supports one document up to 64 KiB and 20,000 matching characters. It shows the first 80 simple text fields. Structured changes replace just the edited scalar. Direct source edits may normalize line endings. Use RenderCV 2.8 built-in themes and bundled fonts. Omit photos, embedded images, raw Typst, custom tags, anchors, aliases and external design or locale files. OfferPlus preserves output paths and switches in settings.render_command but ignores them during rendering. Keep ordinary web links. Large or deeply nested documents can exceed renderer limits. See [gateway setup and verification](../backend/rendercv/README.md).
