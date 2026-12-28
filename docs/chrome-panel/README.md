# OfferPlus for Chrome · v0.2.0 store draft

## Short description

Check a listing, save a job, review your résumé and choose which answers to fill from one Chrome side panel.

## Description

Select the OfferPlus toolbar icon on an HTTPS job listing. Check the employer, title and requisition before saving. See prior applications, reapplication restrictions, historical H-1B filings and sponsorship wording separately. Saving a job leaves your application count unchanged.

Open Résumé to review a description before sharing it with ResumeGPT. Choose what to share back from the private editor. You can return without sharing.

On supported Workday, Greenhouse and Lever forms, choose a local Profile JSON file. Edit or exclude answers, approve replacements individually and select Fill selected. Check the results on the employer’s page. You handle sensitive questions, uploads and submission. A site can save approved changes immediately.

Sign in to use connected features. Upgrading from 0.1.0? Choose Reconnect in the panel. Click the icon again on a new tab or site to grant temporary access. Close the panel to discard pending answers. Already filled fields stay on the page.

## Draft screenshots

The [Chrome workflow](../../.github/workflows/chrome-extension.yml) builds a `store-panel-screenshots` artifact from fictional records. Use these panel-only captures for review before final store sizing and approval.

| Section | File | Caption |
| --- | --- | --- |
| Job | `panel-checked.png` | Check application history and save a job. |
| Résumé | `return-320.png` | Review the working version, linked résumé and confirmed file separately. |
| Autofill | `Greenhouse-panel.png` | Edit answers and choose what to fill. |

To reproduce them, run the [isolated Chrome fixtures](../../extension/README.md#preview-locally) and the local ResumeGPT workflow step. Open `extension/.output/gallery/` after the run. Keep screenshots outside the source tree and the extension package.
