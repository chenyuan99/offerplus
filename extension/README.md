# OfferPlus for Chrome

This Manifest V3 pilot reads the active HTTPS listing when you open the popup. Review the title, employer, source URL and sponsorship wording before selecting **Check job** or **Save job**. Check history before recording an application. **Mark as applied** records a submission you already made. It never interacts with the employer's form.

## Preview locally

Use Node 24 in this directory. Run these commands with no production credentials.

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
npm run zip
./node_modules/.bin/playwright install chromium
npm run smoke
```

Load `.output/chrome-mv3` as an unpacked extension. The default preview uses the reserved `preview.invalid` host for the intercepted Chrome test fixture. Capture and editing work offline. Account operations require a configured pilot build. CI tests the contents of the generated ZIP and saves its checksum alongside it.

## Connect a private pilot

1. Test migrations on a representative database before merging to develop. The extension migration requires the existing application events, employer cooldowns and H-1B tables. Run `supabase/functions/agent-api/integration/run.sh` from the repo root with Docker and Deno available.
2. Deploy the Agent API and web changes together. The Edge Function authenticates the web session against Supabase Auth, exchanges a single-use PKCE code and verifies short-lived hashed grants on extension operations. Existing API keys remain separate. Verify the gateway accepts opaque bearer credentials and the function rejects unauthenticated calls.
3. Set `OFFERPLUS_API_ORIGIN` to the project's HTTPS Supabase origin and `OFFERPLUS_WEB_ORIGIN` to the web origin serving this release. Run `npm run zip`. Install the unpacked build in a test profile. Record its ID from Chrome's extensions page. A store build has its own ID.
4. Set both the web build variable `NEXT_PUBLIC_CHROME_REDIRECTS` and the Edge Function variable `CHROME_REDIRECTS` to a comma-separated list of exact approved callbacks of the form `https://<extension-id>.chromiumapp.org/offerplus`. Use the development ID only in staging. Use the assigned store ID in production. Missing configuration disables access. Never put API keys or credentials in the extension.
5. Open a job, select **Connect OfferPlus**, sign in if prompted and approve access. Reopen the popup if Chrome closed it. Verify checks, bookmark and confirmed application history with two test accounts. Test disconnect and web revocation at `/saved-jobs`.

## Data use and rollback

The popup requests temporary tab access and scripting for extraction, identity for web consent, session storage for the token and one API origin for checks and tracking. A popup refresh or change of selected job discards the previous results. The page description is classified locally. Only listing metadata goes to OfferPlus for checks and saves. Recording additionally sends a bookmark identifier, confirmation and date. The backend retains saved jobs and application records in the user's account. Disconnecting revokes access and preserves records. No resume, form answers or full page text are collected. A historical filing is not a sponsorship promise.

Before distributing, verify each live site and the generic fallback, check the ZIP digest against the tested build, review retention and store disclosures, and record the commit, Chrome version, date and results. Pause rollout on data exposure or duplicate writes. Clear `CHROME_REDIRECTS` to disable extension access and invalidate outstanding grants before re-enabling. Roll back the client and API first and retain user records. The default build is for testing only.
