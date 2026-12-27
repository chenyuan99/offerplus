# API Contract & Type Synchronization

This document explains how the frontend and backend stay in sync using OpenAPI and auto-generated TypeScript types.

## Overview

The API contract is defined in **`backend/openapi.yaml`**, which is the single source of truth for all API endpoints, request/response schemas, and authentication.

Frontend TypeScript types are **auto-generated** from this spec, ensuring perfect alignment between what the frontend expects and what the backend provides.

## Architecture

```
backend/openapi.yaml (Single Source of Truth)
         ↓
openapi-typescript
         ↓
frontend/src/types/api.ts (Auto-generated, Do Not Edit)
         ↓
frontend/src/services/api.ts (Uses generated types)
         ↓
React Components (Always use correct types)
```

## Updating the API Contract

### When you add/change a backend endpoint:

1. **Update the OpenAPI spec:**
   ```bash
   # Edit backend/openapi.yaml
   # Add your new endpoint to the paths section
   ```

2. **Regenerate frontend types:**
   ```bash
   cd frontend
   npm run generate:api-types
   ```

3. **The TypeScript compiler will:**
   - ✅ Flag any breaking changes
   - ✅ Auto-complete endpoints in the IDE
   - ✅ Validate request/response shapes

### Example: Adding a new endpoint

1. Add to `backend/openapi.yaml`:
   ```yaml
   /api/companies/{id}/:
     get:
       summary: Get company details
       tags:
         - Companies
       parameters:
         - name: id
           in: path
           required: true
           schema:
             type: integer
       responses:
         '200':
           description: Company details
           content:
             application/json:
               schema:
                 $ref: '#/components/schemas/Company'
   ```

2. Regenerate types:
   ```bash
   npm run generate:api-types
   ```

3. Update `frontend/src/services/api.ts`:
   ```typescript
   export const companiesApi = {
     get: (id: number) => api.get<Company>(`/api/companies/${id}/`),
   };
   ```

4. Use in components - TypeScript autocomplete will guide you:
   ```typescript
   const { data } = await companiesApi.get(1); // Type-safe!
   ```

## Current Generated Types

The generated `frontend/src/types/api.ts` includes:

- **Paths**: All endpoint definitions (`/api/auth/login/`, `/api/applications/`, etc.)
- **Schemas**: Request/response models (User, Application, UserProfile, etc.)
- **Operations**: Typed request/response pairs for each endpoint

## Using Generated Types

### Avoid doing this:
```typescript
// ❌ Manual types (can drift from spec)
interface Application {
  id: number;
  title: string;
}
```

### Do this instead:
```typescript
// ✅ Use auto-generated types
import type { paths } from '../types/api';

type Application = paths['/api/applications/']['get']['responses']['200']['content']['application/json'][number];
```

### Or use helper types:
```typescript
import type { paths } from '../types/api';

// Get request body type
type CreateApplicationRequest = paths['/api/applications/']['post']['requestBody']['content']['application/json'];

// Get response type  
type CreateApplicationResponse = paths['/api/applications/']['post']['responses']['201']['content']['application/json'];
```

## Validation Workflow

### TypeScript Compilation
```bash
npm run build
```
If the spec changed and code doesn't match, TypeScript will error immediately.

### Runtime Contract Testing (Future)
We recommend adding contract tests with Dredd:

```bash
npm install -D dredd
dredd backend/openapi.yaml http://localhost:8000
```

This validates:
- ✅ All endpoints exist
- ✅ Request parameters match spec
- ✅ Response schemas match spec
- ✅ Status codes are correct

## Best Practices

1. **Never manually edit `src/types/api.ts`** - it's auto-generated
2. **Update the OpenAPI spec first** - then regenerate types
3. **Use TypeScript strict mode** - catches type mismatches
4. **Test endpoints against spec** - add Dredd to CI/CD
5. **Keep spec and code in same PR** - spec + implementation together

## Common Patterns

### Using API types in components:
```typescript
import type { paths } from '../types/api';
import { applicationsApi } from '../services/api';

type Application = paths['/api/applications/']['get']['responses']['200']['content']['application/json'][number];

export function ApplicationList() {
  const [apps, setApps] = useState<Application[]>([]);
  
  // Types are enforced throughout
  const handleFetch = async () => {
    const { data } = await applicationsApi.list();
    setApps(data); // Type-safe
  };
}
```

### Typing API responses:
```typescript
// ✅ Correct - types inferred from spec
const response = await applicationsApi.create({
  company: { id: 1, name: 'Google' },
  job_title: 'SWE', // Required
  status: 'APPLIED', // Enum enforced
});

// ❌ Wrong - TypeScript will error
const response = await applicationsApi.create({
  company: { id: 1 },
  job_title: 'SWE',
  status: 'INVALID_STATUS', // Error: not in enum
});
```

## Regenerating Types

Whenever the OpenAPI spec changes:

```bash
cd frontend
npm run generate:api-types
```

This is fast (~50ms) and safe - it only overwrites the generated file.

## Troubleshooting

**Q: TypeScript says type doesn't exist**
- Run `npm run generate:api-types` to regenerate
- Check OpenAPI spec has the path defined

**Q: IDE autocomplete not working**
- Restart TypeScript server (Cmd+Shift+P → "Restart TS Server" in VS Code)
- Ensure `src/types/api.ts` exists

**Q: Breaking type changes in spec**
- Run build: `npm run build`
- TypeScript will show exactly what broke
- Fix code to match new spec

## Files Involved

| File | Purpose | Edit? |
|------|---------|-------|
| `backend/openapi.yaml` | API contract definition | ✅ Yes |
| `frontend/src/types/api.ts` | Auto-generated types | ❌ No |
| `frontend/package.json` | Has generate:api-types script | ✅ Update scripts |
| `frontend/src/services/api.ts` | API client using types | ✅ Yes |

## Next Steps

1. **Review the generated types:**
   ```bash
   cat frontend/src/types/api.ts | less
   ```

2. **Test the type system:**
   ```bash
   cd frontend
   npm run build
   ```

3. **Add contract testing (optional):**
   ```bash
   npm install -D dredd
   ```

4. **Add to CI/CD** (optional):
   - Run `npm run generate:api-types` before build
   - Fail if types changed (ensuring spec is kept in sync)

## Agent API

### Application archive (Agent API)

`GET /applications` lists non-archived applications. Use `GET /applications?archived=true` for the archive with the same search, status and limit options. Look up both lists before creating a new application for a late reply. Archived applications remain available by ID. Recording progress returns them to the main list. Use **Restore** on the dashboard to keep an unanswered role active. The API's existing restore endpoint handles soft deletion only.

### Employer cooldowns (Agent API)
Authenticated bearer requests: `GET /cooldowns`, `GET /cooldowns/eligibility?company=Example%20Employer`, `POST /cooldowns` (upsert by normalized company; fields company_name, starts_on, eligible_on nullable, reason, notes optional), and `POST /cooldowns/:id/clear` with `{"confirm":true}`. Dates use YYYY-MM-DD and UTC boundaries. States: active, unknown_end, scheduled, expired, cleared, review_required, untracked. Active, unknown_end and review_required block applying. A punctuation or legal-suffix variant with a possible restriction yields review_required. On errors or uncertain aliases, stop and verify; untracked does not guarantee eligibility. Historical application recording is unaffected.

### Resume analysis (Agent API)

`POST /functions/v1/agent-api/resume/analyze` accepts the existing authenticated Agent API bearer token (`Authorization: Bearer op_…`) and a JSON body:

```json
{"job_description":"Java Scala","resume_text":"Java Python"}
```

`job_description` is required; omit `resume_text` to use the authenticated caller's stored profile resume. Each text must be nonblank and at most 20,000 characters; unknown request fields such as an owner ID are rejected.

Response (200): `similarityScore`, `keywordCoverage`, `matchedKeywords`, `missingKeywords`, and `resumeOnlyKeywords` from the shared web/API lexical matcher. Scores are percentages (0–100) describing text similarity and coverage, not hiring probability. The endpoint neither stores the pasted text nor creates or changes applications, and does not send input to an AI provider.

Errors: 400 for invalid JSON/input, 401 for missing or invalid bearer token, 413 for oversized JSON body, 422 when stored resume text is unavailable, 502 for profile database errors. Errors contain actionable messages without raw upstream details or resume text.

### Confirm a prior external resume submission

Use the Agent API base `/functions/v1/agent-api` with the caller's personal bearer key. Extension tokens cannot use these operations. No operation contacts an employer or AI provider.

1. Verify the receipt and application identity, then create or update the application separately. Reuse the exact immutable version if known. Otherwise `POST /resume/versions` with `{"confirm":true,"name":"Test","resume_text":"Synthetic"}` returns 201 with `id,name`. Limits are 120 and 20,000 characters. This creates a snapshot on each call. Reconcile an unknown result in the version list before retrying.
2. `GET /applications/{id}/resume-submission` returns 200 with `application_id`, nullable `linked_version_id` (current draft), and nullable `submission` (confirmed pointer). Check this before and after writing.
3. Only after explicit user approval of this receipt, version, draft replacement and any private file storage, `POST /applications/{id}/resume-submission` with JSON like the following.

```json
{"confirm":true,"version_id":"4e17214d-b078-4eb5-9722-e3216a319d90","idempotency_key":"99ad7465-123f-47a6-9aa9-a214636ff06c","occurred_on":"2025-04-01","method":"Portal","requisition":"R1"}
```

Use the actual calendar date (YYYY-MM-DD, no future dates UTC), nonblank method and requisition (up to 200 characters each). Use one stable UUID per receipt, including across retries. A different receipt needs a different key even with identical bytes. For an authorized original, add all three fields together using a trusted client directly to OfferPlus.

- `file_name` is a PDF or DOCX basename of at most 255 characters.
- `file_base64` is canonical standard base64 of the original, 1 byte to 5 MiB decoded. The JSON body limit is 7,006,892 bytes. Encrypted or oversized ZIP archives are unsupported.
- `sha256` is the local 64-digit hex digest. PostgreSQL verifies the bytes, stores them privately with a generated checksum and commits the event, link and confirmation together. No bytes are returned. Never put files in logs or model prompts.

POST returns the same state as GET plus `recorded_event_id` (200). A non-null `submission` contains `event_id`, `version_id`, `idempotency_key`, `occurred_on`, `method`, `requisition`, `provenance` (`original` or `text_only`), `file_name` and `sha256`. File fields are null for text only. Legacy confirmations can lack event metadata. An exact replay returns the original event ID and current state without moving a newer pointer or overwriting timeline corrections. Use the original request on retry even after a correction. A changed payload for a used key returns 409. Invalid fields or digest return 400, missing authentication 401, inaccessible application/version 404, oversized body 413. Treat server or transport failures as unknown. Verify the event ID, version, receipt details and checksum by reading back. Report partial results if anything is missing or differs. Never retry the employer submission.
