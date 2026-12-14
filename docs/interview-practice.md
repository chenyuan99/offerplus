# InterviewGPT practice library

Visitors can open /interview anonymously. Each exercise includes a prompt, hint, worked solution and follow-up. Company guides group original exercises by product domain. Do not imply that a company asked a question or endorsed the material.

## Review an exercise

1. Write original, self-contained plain text with invented examples. Never paste candidate notes, application data, personal identifiers, company documents, attachments or private paths into a branch or PR. Review locally before the first push. Public Git history and preview builds can expose the first commit.
2. Add one record to `frontend/src/interview/problems.json`. Use a unique lowercase slug, a topic, difficulty, duration in minutes, title, prompt, hint, solution and followUp. Separate SQL from its explanation with a blank line.
3. Check the reasoning, examples, ownership and privacy. Run `python3 -I scripts/interview/validate.py --fingerprint SLUG` and add only the reviewed slug and digest to `frontend/src/interview/approved.json`. A digest detects drift. It cannot establish that a submission is safe.
4. Run `python3 -I scripts/interview/validate.py` and `python3 -B -m unittest discover -s scripts/interview`. From frontend run `npm test -- --run` and `npm run build`. Inspect the generated page and sitemap. Have a reviewer check the complete diff, including any guide edits.

## Data boundaries

The catalog is local to the build. Search, role planning and completion use the browser. Role links carry only a general track. People sharing a browser profile can see its study preferences and completion history. Draft responses stay in component memory. Consenting signed-in users can send the question and answer to OpenAI through the existing authenticated JobGPT function. The app does not attach a profile or resume.

## Search

After changing the Rust matcher run `bash frontend/scripts/build-search.sh` with rustup and Node available. Commit the generated module with its source. The build uses a pinned Rust toolchain and the browser can fall back to JavaScript.
