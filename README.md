<img src="https://github.com/user-attachments/assets/1c93f0ea-c4fd-401e-a62e-a55564969422" width="150">

# OfferPlus

An Offer seeker powered by GPT.

[![](https://dcbadge.limes.pink/api/server/X24GHUwtHW?style=flat)](https://discord.gg/X24GHUwtHW?style=flat)
[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/chenyuan99/offerplus)
[![Powered by Supabase](https://img.shields.io/badge/Powered%20by-Supabase-3ecf8e?style=flat&logo=supabase)](https://supabase.com)

## Table of Contents

- [Project Description](#project-description)
- [Team](#team)
- [ATS Parsing](#ats-parsing)
- [Data Vendors](#data-vendors)
- [Project Structure](#project-structure)
- [Agent skills](#agent-skills)
- [Development](#development)
- [License](#license)
- [Reference](#reference)
- [Acknowledgement](#acknowledgement)

## Project Description

Offer+ is an AI-powered job offer seeker that helps users find job opportunities using GPT technology.

## Team

- **Maintainer**: Yuan Chen
- **Developer**: Jingyu Xiong

## ResumeGPT

Analyze a resume against a job description, rank multiple roles, review matched and missing keywords, save named resume versions, and link results to your application records. Optional AI tailoring and semantic comparison use authenticated server-side functions. See [ResumeGPT guide](docs/ResumeGPT.md).

## ATS Parsing

[Easy ATS Checker](https://easyatschecker.streamlit.app/)

## Data Vendors

1. New Grad
2. Internship
3. [icc.fyi](https://icc.fyi)
4. [USCIS](https://www.uscis.gov/)

## Project Structure

```
offerplus/
├── backend/                 # Backend services
├── frontend/               # React frontend application
├── h1b/                    # H1B data processing
├── mcp/                    # Local MCP server for managing applications (see mcp/README.md)
├── supabase/              # Supabase configuration and scripts
│   ├── migrations/        # Database migrations
│   ├── scripts/           # Utility scripts
│   │   ├── test_supabase_storage.py
│   │   └── upload_to_supabase.py
│   └── config.toml
├── docs/                  # Documentation
├── scripts/               # General utility scripts
└── templates/             # Document templates
```

## Employer cooldowns

On the dashboard, record an employer's reapplication restriction with its source, start date, and earliest eligible date. Leave the eligible date blank until verified. Use **Edit** to update the same employer or **Clear** after confirming the restriction has ended. Multiple applications at that employer keep their original statuses.

Agents should check eligibility immediately before every external submission. A blocked result, an uncertain employer identity, or an unavailable check requires human review. Reaching the eligible date only updates the displayed status. See the [MCP workflow](mcp/README.md#employer-cooldowns) and [Agent API](API_CONTRACT.md#employer-cooldowns-agent-api).

## Agent skills

Install or use the [public OfferPlus agent skills](skills/README.md) for resume matching and version tracking, application management, and Gmail status reconciliation. Configure your own authenticated connections; no personal data or credentials are bundled.

## Development

### Production container

The standalone frontend image runs Nginx as a non-root user on container port 8080. To build and serve it locally:

```sh
docker build -t offerplus-frontend .
docker run --rm -p 8080:8080 offerplus-frontend
```

Map host port 80 to container port 8080 if needed. Vercel and the local development Compose service are unchanged.

### Supabase Setup

The project uses Supabase for backend services. Utility scripts are located in `supabase/scripts/`:

- **test_supabase_storage.py**: Test Supabase Storage connection and operations
- **upload_to_supabase.py**: Upload H1B data to Supabase database

### Importing applications from CSV

From the repository root, run `npm run upload-applications -- path/to/applications.csv` for a CSV stored inside the checkout. To import a private file from Downloads, pass it through standard input with `npm run upload-applications -- - < "$HOME/Downloads/applications.csv"`. The frontend uploader accepts the same inputs.

### Running Supabase Scripts

```bash
# Test Supabase Storage connection
python supabase/scripts/test_supabase_storage.py

# Upload H1B data
python supabase/scripts/upload_to_supabase.py
```

Make sure to set up your `.env` file with the required Supabase credentials before running these scripts.

## License

Apache 2 License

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
