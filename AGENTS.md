# OfferPlus agent guide

These instructions apply to all agents working anywhere in this repository. `CLAUDE.md` only imports this file (`@AGENTS.md`), so edit `AGENTS.md`.

## Project Overview

OfferPlus is an AI-powered job offer seeker built with:
- **Web frontend**: Vite, React 19, TypeScript, React Router 7 and Tailwind CSS 4 (not Next.js)
- **iOS app**: SwiftUI in `mobile/`
- **Browser extension**: `extension/`
- **Backend**: Python services
- **Database**: Supabase (PostgreSQL + Storage)
- **Auth**: Supabase Auth

## Directory Structure

Key directories for development:

- **frontend/**: Web app (React, TypeScript, Tailwind)
- **mobile/**: iOS app, share extension and widget (SwiftUI)
- **extension/**: Chrome extension
- **backend/**: Python backend services
- **supabase/**: Database configuration, migrations, and utility scripts
- **h1b/**: H1B visa data processing
- **scripts/**: General utility scripts

## Development Workflow

### Specifying and verifying a change

Run OpenSpec from the repository root. Use `openspec list --json` to find an existing change. For a new feature, use `openspec new change <change-name>` and write the proposal, requirements, scenarios, and tasks in its change directory. Use `openspec status --change <change-name>` and `openspec instructions apply --change <change-name> --json` to identify the next task. Check off tasks after verifying their behavior. Validate the change with `openspec validate <change-name> --strict`.

Use AWS Labs Duvet to link each requirement to its implementation and tests. For an example, see `openspec/changes/add-employer-cooldowns/specs/employer-cooldowns/spec.md`. Next to both roles, put the repository-relative spec path and section anchor after `//=`, then quote the exact requirement after `//#`. Use `--=` and `--#` for SQL or `#=` and `##` for Python.

Active deltas are discovered automatically. Check [.duvet/base.toml](.duvet/base.toml) for shared patterns. For files outside them, add `sources` or `tests` lists of root-relative globs in `.duvet/features/<feature>.toml` like [the artwork example](.duvet/features/owlffer-artwork.toml). Tests take precedence over matching implementation patterns. On archive, add the synchronized target to that feature file, e.g. `accepted = ["openspec/specs/<capability>/spec.md"]`, and retarget both roles. Never edit or commit the generated `.duvet/config.toml`.

Use Python 3.11+ and install the pinned CLI with `cargo install duvet --version 0.4.2 --locked`. From the repository root, regenerate and check registration before every report.

```bash
openspec validate --all --strict
python3 -I scripts/traceability/check.py --generate &&
  duvet report --ci --require-citations --require-tests
```

Open `.duvet/reports/report.html` to inspect coverage. Run the behavioral tests separately. The report checks that annotations match the specification.

### Required CI and SonarCloud checks for every pull request

1. When opening a pull request and after every push, check the latest head SHA in GitHub's **Checks** tab or API. Wait for all applicable CI checks and **SonarCloud Code Analysis** to finish.
2. Require a passing SonarCloud quality gate. Inspect **New issues** and the check annotations even when the gate passes. Fix issues introduced by the pull request and rerun the checks on the updated commit.
3. For any failed check, open **Details**, inspect the logs, fix the cause, and push the changes. Never bypass a check to get a passing result.
4. Investigate skipped or missing checks and confirm whether they apply. If a required result is unavailable or a failure remains unresolved, report the blocker and leave the pull request unmerged.
5. Report the verified SHA, CI results, SonarCloud gate and new issue count. Immediately before merging, confirm that the head SHA still matches the verified commit. If it changed, repeat the review.

### Setup

1. Clone the repository
2. Create a `.env` file based on `.env.example` with Supabase credentials
3. Set up frontend: `cd frontend && npm install`
4. Set up backend dependencies as needed

### Supabase Scripts

Utility scripts are located in `supabase/scripts/`:

- **test_supabase_storage.py**: Verify Supabase Storage connectivity
- **upload_to_supabase.py**: Upload H1B data to the database

Run scripts from the project root:
```bash
python supabase/scripts/test_supabase_storage.py
python supabase/scripts/upload_to_supabase.py
```

### Database Migrations

Database migrations are stored in `supabase/migrations/` and should be applied through Supabase CLI or dashboard.

## Common Tasks

### Working with Frontend

```bash
cd frontend
npm install      # Install dependencies
npm run dev      # Start dev server
npm run build    # Build for production
npm run lint     # ESLint, fails on any warning
npx vitest run   # Run tests once (npm test starts watch mode)
npm run storybook  # Component stories on port 6006
```

### UI and design

Read the design doc for the surface before you change UI: `frontend/DESIGN.md` for web, `mobile/design.md` for iOS, and `docs/Owlffer.md` for the mascot. Follow those docs for colors, type, components, layout, forms, tables and icons. Update the doc when you change a pattern.

- **Brand color**: the web primary is `#861F41` (hover `#621531`). Tailwind has no custom tokens yet (`frontend/tailwind.config.js` is empty), so write it as `bg-[#861F41]`, `text-[#861F41]` and so on, in uppercase.
- **Dark mode**: `ThemeSelector` sets `data-theme` on `<html>`. `frontend/src/styles/theme.css` maps exact utility class strings to dark colors. Do not use Tailwind `dark:` variants, which follow the OS setting rather than the selector. Use the gray, semantic and brand classes that `theme.css` already covers. If you need a new color, add its dark rule there. Check every new screen in light and dark mode.
- **Status colors**: use `getStatusStyle` from `frontend/src/lib/applicationStatus.ts`, the shared map behind the "Status badges" table in `frontend/DESIGN.md`. Do not add a new mapping. Always show the status as text, not only as color.
- **States**: give every list, form and data view a loading state (`LoadingSpinner`, or `OwlfferLoader` on the dashboard), an empty state with a next step, and a visible error state. Forms show inline field errors and disable the submit button while saving.
- **Responsive and accessible**: build mobile first and check narrow widths. Meet WCAG 2.1 AA contrast in both themes, keep focus visible with the brand ring, label every input, and give icon-only buttons an `aria-label`. Icons come from `lucide-react`.
- **Copy**: use plain, short, encouraging sentences in sentence case. Job hunting is stressful, so word rejections and errors neutrally and say what the user can do next.
- **Stories**: add or update Storybook stories for new components, covering their focus, loading, empty and error states.

### Working with Backend

Backend code is organized by feature with Python services and scripts.

### Working with Supabase

- Access Supabase dashboard: https://app.supabase.com
- Apply migrations through Supabase CLI or SQL editor
- Review schema using `supabase/config.toml`

## Environment Variables

Required environment variables (see `.env.example`):

- `VITE_SUPABASE_URL`: Supabase project URL
- `VITE_SUPABASE_ANON_KEY`: Anonymous API key
- `SUPABASE_SERVICE_ROLE_KEY`: Service role key (for admin operations)

## Key Files and Their Purpose

- **frontend/src/**: React components and utilities
- **backend/**: Python service implementations
- **supabase/migrations/**: SQL migration files
- **supabase/config.toml**: Supabase local development config
- **README.md**: User-facing project documentation

## Naming Conventions

- **Files**: PascalCase for components, camelCase for utilities
- **Directories**: lowercase with hyphens for multi-word names
- **Components**: PascalCase matching filename
- **Functions**: camelCase
- **Constants**: UPPER_SNAKE_CASE

## Running Tests

Tests are configured in the project. Check individual directories for test scripts:
- Frontend: `cd frontend && npx vitest run` (plain `npm test` starts watch mode)
- Backend: Follow backend-specific test instructions

## Committing Changes

Follow conventional commit messages:
- `feat:` New feature
- `fix:` Bug fix
- `docs:` Documentation changes
- `refactor:` Code refactoring
- `test:` Test additions/changes
- `chore:` Build/dependency updates

Example: `feat: add H1B data filtering`

## Troubleshooting

### Supabase Connection Issues

If you encounter connection errors when running Supabase scripts:

1. Verify environment variables are set correctly
2. Check Supabase project status in dashboard
3. Ensure API keys have appropriate permissions
4. Run with service role key if needed: `python script.py --service-key`

### Frontend/Backend Integration

- Frontend communicates with Supabase directly via API keys
- For sensitive operations, use service role key through secure backend endpoints
- Check browser console and backend logs for errors

## Getting Help

- Check existing documentation in `docs/` directory
- Review commit history for similar changes
- Refer to Supabase documentation: https://supabase.com/docs
- Check frontend framework docs: React, React Router, Vite and Tailwind CSS 4
