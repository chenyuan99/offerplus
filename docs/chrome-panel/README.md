# OfferPlus for Chrome · v0.2.0 store draft

## Short description

Check a listing, save a job, review your résumé and choose which answers to fill from one Chrome side panel.

## Description

Select the OfferPlus toolbar icon on an HTTPS job listing. Check the employer, title and requisition before saving. See prior applications, reapplication restrictions, historical H-1B filings and sponsorship wording separately. Saving a job leaves your application count unchanged.

Open Résumé to review a description before sharing it with ResumeGPT. Choose what to share back from the private editor. You can return without sharing.

On supported Workday, Greenhouse and Lever forms, choose a local Profile JSON file. Edit or exclude answers, approve replacements individually and select Fill selected. Check the results on the employer’s page. You handle sensitive questions, uploads and submission. A site can save approved changes immediately.

Sign in to use connected features. Upgrading from 0.1.0? Choose Reconnect in the panel. Click the icon again on a new tab or site to grant temporary access. Close the panel to discard pending answers. Already filled fields stay on the page.

## What’s new in 0.2.0

One click opens your job in a side panel. Switch among Job, Résumé and Autofill while the listing stays open. Review a description before sending it to ResumeGPT. Share a limited summary back or return without sharing. Check which résumé is linked and which file you confirmed sending.

The panel pauses if the job details and destination disagree. Check and Save compare existing bookmarks with the reviewed job before showing Saved. A lost Save response stays unconfirmed across tab switches. Retry the same job in the open panel to check for a matching save first. Upgrading from 0.1.0 requires Reconnect for résumé access in your OfferPlus account.

## Permissions and privacy

- **activeTab and scripting** read the granted HTTPS listing and review supported forms locally. A new tab or site can require another toolbar click. No persistent job-site access.
- **sidePanel** shows the review next to the page. **identity** handles consent through OfferPlus. **storage** holds a short-lived grant in Chrome session storage and a local reconnect reminder until consent.
- **One Supabase API host** handles account operations. Only the configured OfferPlus website can connect to the extension for the paired résumé flow. To avoid duplicate writes, Check and Save can read the account’s saved jobs inside the extension worker. Check and Save share the job title, employer, site and link. Recording a past submission also sends the bookmark ID and date. Filing history does not predict sponsorship.
- An approved description can replace saved text. The paired panel receives version labels and identifiers, keyword counts, coverage, confirmation status, event ID and sent date. Résumé text, evidence and documents stay in the editor.
- Autofill proposals stay in panel memory for up to two minutes. OfferPlus never receives the local profile answers. Employer sites may autosave approved changes. Edit a replacement and you must approve it again. Complete custom questions, sensitive fields, uploads and submission yourself.
- Account records survive disconnect and uninstall. Use Account → Disconnect or revoke all Chrome sessions from Saved jobs. Review [privacy](https://www.offerplus.io/privacy) for service logs, daily feature counts and deletion options. [Support](https://www.offerplus.io/support) can help with access.

## Troubleshooting

Click the section you want. For keyboard use, press F6 as needed, then Tab until a section has a visible outline. Then use J, R or A for Job, Résumé or Autofill. If no outline appears, do not type. Letters can reach an employer field. Check focus again each time you reopen the panel.

If you see a previous listing or the panel is waiting for details, reload the correct listing and click the toolbar icon. Verify the employer, role and requisition. If a link is shared or a bookmark conflicts, check Account → Saved jobs and open the original posting at its own address. For a missed save response, return to that listing in the same session and select Save job. After a restart or account change, check Saved jobs first. Reconnect for an expired grant. On unsupported application steps, check or save from the public listing.

## Store screenshots

Use the reviewed synthetic 1280 × 800 PNG set outside the source tree. Raw [CI gallery](../../.github/workflows/chrome-extension.yml) captures are test evidence only. Treat the store images and listing as separate submission materials. Upload only the [verified store ZIP](../../extension/README.md#chrome-web-store-release) as the extension.

| File | Caption |
| --- | --- |
| 01-job.png | Check your history before saving a job. |
| 02-resume.png | Compare your working résumé, linked version and confirmed file. |
| 03-autofill.png | Choose which answers to fill and approve replacements individually. |

## Rollback

Pause rollout on misdirected job details, duplicate writes, unexpected form changes or data exposure. Record the affected package digest and browser version without applicant data. For a security incident the authorized operator can disable extension grants as described in [Data use and rollback](../../extension/README.md#data-use-and-rollback). Preserve account records. Verify the previous client against the current API and migrations in isolation. Use the existing item’s rollback option if available, or prepare the last compatible source as a reviewed higher patch version. Verify upgrade, reconnect and a single safe save before resuming.
