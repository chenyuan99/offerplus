<img src="mobile/OffersPlus/Assets.xcassets/AppIcon.appiconset/AppIcon-1024.png" alt="Owl’ffer, the OfferPlus owl on mint" width="150" height="150">

# OfferPlus

Track job applications, compare resumes with job descriptions, and explore H-1B employer data.

[![](https://dcbadge.limes.pink/api/server/X24GHUwtHW?style=flat)](https://discord.gg/X24GHUwtHW?style=flat)
[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/chenyuan99/offerplus)
[![Powered by Supabase](https://img.shields.io/badge/Powered%20by-Supabase-3ecf8e?style=flat&logo=supabase)](https://supabase.com)

[Get started](#development) · [Tech stack](#tech-stack) · [Documentation](docs/README.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

<a id="project-structure"></a>

## Tech stack

| Area | How OfferPlus uses it |
| --- | --- |
| [Web app](frontend/) | React and TypeScript power the dashboard. Vite builds the app and Tailwind CSS handles styling. |
| [iPhone and iPad](mobile/) | SwiftUI powers the tracker, WidgetKit shows application statuses, and the [Share Extension](mobile/OffersPlusShare/) saves jobs from Safari. |
| [Chrome extension](extension/) | WXT packages the React and TypeScript side panel as a Manifest V3 extension for checking and saving jobs. |
| Accounts and data | Supabase Auth handles sign-in, [PostgreSQL](supabase/migrations/) stores application records, and Supabase Storage holds uploaded files. |
| APIs | [Supabase Edge Functions](supabase/functions/) run TypeScript on Deno. See the [OpenAPI schema](backend/openapi.yaml) and [Agent API](docs/API_CONTRACT.md#agent-api). |
| Resume analysis | [Rust compiled to WebAssembly](resume-core/) extracts DOCX text in the browser. The [TypeScript matcher](supabase/functions/_shared/resume-match.ts) compares keywords. |
| Optional AI features | With your consent, server-side functions call the OpenAI API for [semantic matching](supabase/functions/resume-semantic/), [resume suggestions](supabase/functions/resume-tailor/) and [JobGPT](supabase/functions/jobgpt-prompt/). |
| [H-1B data](h1b/) | Python aggregates disclosure records into employer summaries for the [explorer](docs/h1b/). |
| Agent integrations | Node.js runs the local [MCP server](mcp/). [Public skills](skills/) describe workflows for managing applications and resumes. |
| Hosting and email | [Vercel](docs/setup/vercel.md) hosts the web app and pull request previews. Cloudflare proxies web traffic and routes support email. |

## Development

[Scripts](scripts/) · [Specifications](openspec/) · [Documentation index](docs/)

### Run the web app

Use the Node.js version in [frontend/.nvmrc](frontend/.nvmrc). From a fresh checkout, create the local configuration with these commands.

```sh
cd frontend
npm ci
cp .env.example .env.local
```

Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `frontend/.env.local` for a development project. Run `npm run dev` from `frontend/` and open the URL Vite prints. See [local accounts](docs/setup/test-accounts.md) for sign-in and [Contributing](CONTRIBUTING.md) for other components.

### Production container

The standalone frontend image runs Nginx as a non-root user on container port 8080. Run these commands from the repository root to build and serve it locally.

```sh
docker build -t offerplus-frontend .
docker run --rm -p 8080:8080 offerplus-frontend
```

Map host port 80 to container port 8080 if needed. See [Vercel configuration](docs/setup/vercel.md) for hosted deployments.

### Data imports

For command-line tools, copy the [root environment example](.env.example) to `.env` and fill in the variables for your tool. Keep private exports outside the checkout.

- **Application CSV** — Install dependencies with `npm ci` at the repository root. Set `SUPABASE_URL` and `SUPABASE_KEY`, then run `npm run upload-applications -- - < "$HOME/Downloads/applications.csv"`. The importer also accepts a repository-relative path for sample files.
- **H-1B** — Follow the [parser and upload guide](h1b/README.md). The uploader resolves data files relative to the `h1b/` working directory.
- **Storage** — Run `python supabase/scripts/test_supabase_storage.py` from the repository root against a development project.

## Features

### ResumeGPT

Analyze a resume against a job description, rank multiple roles, review matched and missing keywords, save named resume versions, and link results to your application records. Optional AI tailoring and semantic comparison use authenticated server-side functions. See [ResumeGPT guide](docs/ResumeGPT.md).

### Application archive

An application that has stayed in **Applied** without a recorded outcome moves to the archive after three calendar months. A January 15 submission stays on the main list through April 15 UTC. A submission receipt or a note edit leaves that deadline unchanged. Recording a later assessment, interview or outcome brings the application back.

Choose **View archive** on the dashboard or in the iOS filter menu. Search by company or title and choose **Restore** to keep the application on the main list permanently. Its dates, status, notes and history stay intact.

Deploy the [archive migration](supabase/migrations/20261227010000_application_archive.sql) before updating clients. The database checks eligibility when lists load.

### Employer cooldowns

On the **Reapply** page, record an employer's reapplication restriction with its source, start date, and earliest eligible date. Leave the eligible date blank until verified. Use **Edit** to update the same employer or **Clear** after confirming the restriction has ended. Multiple applications at that employer keep their original statuses, and the dashboard tags them while the restriction is current.

Agents should check eligibility immediately before every external submission. A blocked result, an uncertain employer identity, or an unavailable check requires human review. Reaching the eligible date only updates the displayed status. See the [MCP workflow](mcp/README.md#employer-cooldowns) and [Agent API](docs/API_CONTRACT.md#employer-cooldowns-agent-api).

### Agent skills

Install or use the [public OfferPlus agent skills](skills/README.md) for resume matching and version tracking, application management, and Gmail status reconciliation. Configure your own authenticated connections.

## Team

- **Maintainer**: Yuan Chen
- **Developer**: Jingyu Xiong

## ATS Parsing

[Easy ATS Checker](https://easyatschecker.streamlit.app/)

## Data Vendors

1. New Grad
2. Internship
3. [icc.fyi](https://icc.fyi)
4. [USCIS](https://www.uscis.gov/)

## License

[Apache License 2.0](LICENSE.md)

## Reference

- [Bilibili Video](https://www.bilibili.com/video/BV1BN411D73i/?spm_id_from=333.999.0.0&vd_source=cdc8383991bc95a3b4742f982fc72004)
- [River Mall](https://riversmall.com/)

## Acknowledgement

<div class="col">
    <a href="https://www.producthunt.com/products/offers-plus?utm_source=badge-follow&utm_medium=badge&utm_souce=badge-offers&#0045;plus"
       target="_blank"><img
            src="https://api.producthunt.com/widgets/embed-image/v1/follow.svg?product_id=577338&theme=neutral"
            alt="Offers&#0032;Plus - AI&#0032;Job&#0032;Hunter | Product Hunt"
            style="width: 250px; height: 54px;" width="250" height="54"/></a>
</div>

## Saved Jobs

[Save a role manually, from Chrome or from swelist](docs/Saved-Jobs.md) and open it in ResumeGPT before applying. [Review product usage in Supabase](docs/Product-Usage.md), including new and repeated swelist saves.
