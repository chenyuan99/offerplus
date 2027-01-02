# OfferPlus for Chrome

OfferPlus 0.2.1 for Chrome (Manifest V3) reads the active HTTPS listing when you open the side panel. Review the title, employer, source URL and sponsorship wording before selecting **Check job** or **Save job**. Check history before recording an application. **Mark as applied** records a submission you already made. It never submits the employer form.

The Chrome toolbar and extension manager use the same Owl’ffer portrait as the OfferPlus browser tab. WXT generates PNGs from `../frontend/public/icons/owlffer.svg` at build time. Run the build from the repository checkout. The ZIP includes the icons and works without a separate frontend installation.

## Keep a job open

Select the OfferPlus icon on an HTTPS listing. Chrome grants temporary access to the active tab and opens one panel. **Job** keeps Check and Save at the bottom. Use **Résumé** for matching and tailoring or **Autofill** to review answers. Supported forms open on Autofill. Use the outlined section tabs to change sections. Use **Account** to open Saved jobs or disconnect.

Click the section you want. For keyboard use, press F6 as needed, then Tab until a section has a visible outline. Then use J, R or A for Job, Résumé or Autofill. If no outline appears, do not type. Letters can reach an employer field. Check focus again each time you reopen the panel.

The open panel follows the active tab. It clears previous results and reads the new listing locally if Chrome still grants access. Click the toolbar icon again on another site or tab. For Chrome pages, the Web Store or a PDF, open the original HTTPS job listing. Confirm the employer, role and requisition after a change. The old listing can remain visible while a site changes its URL or requisition. Check and Save stay unavailable while OfferPlus waits for new details. On an incomplete Workday application, wait up to five seconds. Confirm the named job only if it matches, or enter the current title and employer. These details are for local Autofill only. If the page conflicts with the job, check the employer’s listing and choose **Try again**. A similar application needs a separate decision. On an unrecognized application step, return to the public listing for checks or saving.

If the connection drops while saving, keep the panel open and retry **Save job** with the same details. The panel remembers the unconfirmed attempt across tab changes in this session. After closing the panel or reconnecting, check Saved jobs first. Before saving or reporting a history match, the worker checks job history and compares the saved record in your account. It reads the bookmark list privately, without sending it to the panel. It confirms a match without another write. Incomplete results stay unconfirmed. Check **Account → Saved jobs** before continuing.

**Check job** verifies the destination before **Tailor in ResumeGPT**. Review or paste the description locally. Escape cancels. Approval can save the posting and replace its description. Leaving the review blank keeps existing text. The panel opens the owned workspace by ID and keeps private documents there. The dated **Mark as applied** action records a past application only. It does not confirm a résumé file.

In the signed-in tab, use **Share summary and return to job** under Resume versions. Only the paired tab on the configured OfferPlus origin can connect. Each return checks the account, grant, job and active listing before showing version names and identifiers, confirmed event ID and sent date, and keyword counts. **Back to job without sharing** returns without a new summary. The summary lives in panel memory. Use **Preview résumé**, **Switch version**, **Tailor in ResumeGPT** and **Requirements and evidence** to return to the same editor. Keep unsaved edits in the tab when switching versions. Under **Review submission history**, check the date, version and checksum before confirming the original file. Use **Inspect confirmed file** to focus that exact entry. A version-only confirmation does not identify a file.

Connected builds require migrations `20261229010000_reviewed_panel_transfer.sql` and `20261229020000_panel_workspace.sql`, the updated Agent API and the web app configured with the registered Chrome callback. Reconnect older grants for the new summary scope. The manifest allows web connections only from the configured HTTPS site. Older servers fail closed. After upgrading from 0.1.0 choose **Reconnect** to approve the current scope.

For a local end-to-end run follow the final step in `.github/workflows/chrome-extension.yml` from a clean tested preview. It builds the real web app against synthetic data, serves it on loopback with a short-lived test certificate and uses a fresh Chromium profile with external DNS blocked. The workspace fixture is for automated tests only.

## Review autofill

In the connected side panel, confirm the job on a Workday, Greenhouse or Lever application and choose **Review autofill**. Select a local JSON file in the Profile import format. For example, a file can contain just these sections.

```json
{
  "nameData": {"firstName": "Mira", "lastName": "Park"},
  "contactData": {"email": "mira@example.test", "phoneNumber": "5550100000"},
  "linkedin": "https://example.test/mira",
  "educationData": [{"school": "Example University", "degree": "BS", "fieldOfStudy": "Design"}],
  "jobData": [{"company": "North Studio", "jobTitle": "Designer"}]
}
```

The panel also accepts first_name and last_name as fallbacks, plus github and website. It uses only mapped strings, ignores documents and sensitive sections, and keeps no copy in storage. Job 1 uses jobData[0]. The panel compares existing mapped work and education fields with the local file in memory. It skips a row if the company or school does not match uniquely or a related answer disagrees. It also skips empty rows that could duplicate a displaced record. Check the row order and source for each answer. Edit or uncheck fields. Existing answers require a separate **Replace existing** check. Editing a replacement clears that approval. **Fill selected** shares the approved values with the site, which may autosave them. Review results and site errors before continuing yourself.

Before each edit the panel rechecks the connection and the current form. Choose **Cancel autofill** or press Escape to stop a fill in progress. Leaving Autofill, disconnecting or changing the connection also stops the remaining edits. If you stop a fill, access expires or the page changes, check any entries already made and start a new review. Unfilled drafts stay in panel memory for up to two minutes. Returning to a tab rechecks the grant and original fields. Approve replacements again. Closing the panel drops drafts and leaves filled fields in place. Select the file again after any step, job, account or form change or to retry. The adapter handles a single recognized top-level form with labeled text inputs. Workday and Greenhouse support indexed experience and education. Lever supports standard name, contact and link fields only. Complete custom questions, embedded forms, account steps, sensitive fields, attestations and uploads manually. Autofill never adds rows, navigates or submits.

## Preview locally

Use Node 24 in this directory. Native toolbar tests use Linux with Xvfb, xauth, ImageMagick and xdotool. Run them on a private virtual display only. Run these commands with no production credentials.

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
npm run zip
./node_modules/.bin/playwright install chromium
npm run smoke
unzip -q .output/*-chrome.zip -d .output/tested
xvfb-run -a -s '-screen 0 1400x3200x24' node tests/chromium/panel.test.mjs
OFFERPLUS_API_ORIGIN=https://pilot.test node prepare-pilot.mjs
PILOT_DIRECTORY=.output/pilot xvfb-run -a -s '-screen 0 1400x3200x24' node tests/chromium/panel.test.mjs
PILOT_DIRECTORY=.output/pilot xvfb-run -a -s '-screen 0 1400x3200x24' node tests/chromium/panel.test.mjs --autofill
```

To compare keyboard routing on the same extracted ZIP with Chromium 147, set `CHROMIUM_147` to the absolute path of a disposable Playwright 1.59.1 Chromium executable and rerun the first Xvfb command. The comparison logs native focus at open and reopen, then checks the F6 and letter-key fallback. The newer test browser also exercises arrow keys. Browser focus cycling can intercept them.

Load `.output/chrome-mv3` as an unpacked extension. The side panel identifies offline builds and omits sign-in and account links. The default preview uses the reserved `preview.invalid` host for the intercepted Chrome test fixture. Capture and editing work offline. Account operations require a configured pilot build. CI tests the contents of the generated ZIP and saves its checksum alongside it. The autofill test blocks external DNS and maps exact fixture URLs to loopback. The test pins the packaged icon in a fresh profile, locates the Owl artwork in the virtual toolbar and clicks it with xdotool. No job site is added to the manifest. Panel tests target Chromium’s native side panel and save screenshots under `.output/gallery`. Use a clean output directory for these synthetic tests to avoid mixing pilot keys.

## Connect a private pilot

1. Test migrations on a representative database before merging to develop. The extension migration requires the existing application events, employer cooldowns and H-1B tables. Run `supabase/functions/agent-api/integration/run.sh` from the repo root with Docker and Deno available.
2. Deploy the Agent API and web changes together. The Edge Function authenticates the web session against Supabase Auth, exchanges a single-use PKCE code and verifies short-lived hashed grants on extension operations. Existing API keys remain separate. Verify the gateway accepts opaque bearer credentials and the function rejects unauthenticated calls.
3. Unpack a tested preview into `extension/.output/tested` so its manifest is at `.output/tested/manifest.json`. Run the following from `extension/`. Use the Supabase project that serves the web app. The default website is `https://www.offerplus.io`. For a different site, build the preview with `OFFERPLUS_WEB_ORIGIN` first.

   ```sh
   OFFERPLUS_API_ORIGIN=https://PROJECT_REF.supabase.co node prepare-pilot.mjs
   ```

4. Set `NEXT_PUBLIC_CHROME_REDIRECTS` in the web deployment and `CHROME_REDIRECTS` on the Agent API to the exact callback printed by the command. Preserve any other approved entries using a comma-separated list. Rebuild the web app and verify the function picked up its configuration. Load `.output/pilot` unpacked and confirm Chrome's ID matches the callback. Reuse the same output directory for updates to preserve its public key and ID. Treat this as a private pilot. Use the assigned store ID for distribution. Never include Supabase credentials in the extension.
5. Open a job, select **Connect OfferPlus**, sign in if prompted and approve access. Reopen the side panel if Chrome closed it. Verify checks, bookmark and confirmed application history with two test accounts. Test disconnect and web revocation at `/saved-jobs`.

## Data use and rollback

The side panel requests temporary tab access and scripting for extraction, identity for web consent, session storage for the token and one API origin for checks and tracking. A side panel refresh or change of selected job discards the previous results. The page description is classified locally. Ordinary checks and bookmarks send listing metadata only. **Tailor in ResumeGPT** opens a local review. Approving transfers only the reviewed text and listing metadata and may replace the saved description. Reconnect older grants for this permission. Recording additionally sends a bookmark identifier, confirmation and date. The backend retains saved jobs and application records in the user's account. Disconnecting revokes access and preserves records. No resume, form answers or full page text are collected. A historical filing is not a sponsorship promise.

Before distributing, verify each live site and the generic fallback, check the ZIP digest against the tested build, review retention and store disclosures, and record the commit, Chrome version, date and results. Pause rollout on data exposure or duplicate writes. Clear `CHROME_REDIRECTS` to disable extension access and invalidate outstanding grants before re-enabling. Retain user records and follow the [rollback steps](../docs/chrome-panel/README.md#rollback). The default build is for testing only.

See the [v0.2.0 release notes, store draft and panel captures](../docs/chrome-panel/README.md).

## Chrome Web Store release

Use Node 24, npm and the system unzip at `/usr/bin/unzip`. Run the preview checks first. From this directory
set `OFFERPLUS_API_ORIGIN` to the verified production Supabase project origin
(HTTPS, no path, no key), then run `npm run zip:store`. This pins the website
to https://www.offerplus.io and checks the actual archive before placing it
and SHA256SUMS under `.output/store/`. Verify the digest there with
`shasum -a 256 -c SHA256SUMS`. Run `npm run smoke:store` to recheck and extract that ZIP,
test all five listing fixtures and capture synthetic side panel screens under
`.output/gallery/`. Only upload the extension ZIP, never the
offline CI artifact, the pilot folder or the submission materials.

Update the existing OfferPlus item in the [developer dashboard](https://chrome.google.com/webstore/devconsole/).
Keep changes in draft until release checks pass. For the assigned store ID, allow exactly
`https://lnhiaibfdoebeaccdpamgocajjcnnhib.chromiumapp.org/offerplus` in both settings above, retaining
approved pilot IDs. This is a Chrome identity return URL, not a replacement
for any Supabase Auth provider callback. Use the dashboard public key in a
separate unpacked test copy to verify the assigned ID before testing consent.
Do not put that key in the upload. Verify the production privacy and support
pages, reviewer access, live sites, revocation and recovery before review.

### Version 0.1.0 verification

The submitted ZIP was built from `a941c4a42fb6af6cda9b701d38b8cb7631c13a12`.
Its SHA-256 is `f52ff40dd7499800f0589a453df8148ad05d9fc0828298c75c9265c3efa042ad`.

On December 26, 2026, Chromium 147.0.7727.15 checked, saved and reopened
one live job on each of LinkedIn, Greenhouse, Lever, Workday and a site using
structured JobPosting data. Each test produced one bookmark and no application.
The structured listing needed manual description entry. Review the employer
before saving because some Workday pages omit it or include payroll codes.
