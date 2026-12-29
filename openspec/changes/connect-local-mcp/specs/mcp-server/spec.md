## MODIFIED Requirements

### Requirement: Local stdio transport and configuration
Legacy stdio SHALL require a project URL (HTTPS or loopback HTTP), publishable key and access token and keep diagnostics off stdout without opening a listener.

#### Scenario: Missing configuration
- **WHEN** legacy session mode starts without one of the three required environment variables
- **THEN** it prints an error naming the required variables to stderr and exits with code 1

#### Scenario: Insecure Supabase URL
- **WHEN** `SUPABASE_URL` is `http://example.com`
- **THEN** the server refuses to start with "SUPABASE_URL must use HTTPS (HTTP allowed only for localhost)."

### Requirement: Acting as the signed-in user
Legacy tools SHALL validate the session with Supabase Auth on each call and use the same user token under RLS without service credentials, password storage or refresh.

#### Scenario: Invalid or expired token
- **WHEN** a tool is called and Supabase Auth rejects the access token
- **THEN** the tool returns an error "Authentication failed. Supply a valid user access token." and no database query is made

### Requirement: Application tools
Legacy stdio SHALL preserve its five closed-world application tools with read hints on list and get and a destructive hint on delete.

#### Scenario: List applications
- **WHEN** a client calls `list_applications` with an optional `status`, `limit` (1–100, default 25) and `offset` (0–100000, default 0)
- **THEN** it returns the user's applications ordered by `date_applied` then `id`, newest first

#### Scenario: Create an application
- **WHEN** a client calls `create_application` with `job_title`, `company_name`, `job_link`, `company_link`, `status`, `date_applied` and optional `notes`
- **THEN** the application is created for the authenticated user and returned

#### Scenario: Update an application
- **WHEN** a client calls `update_application` with an `id` and a non-empty `updates` object of application fields
- **THEN** only those fields change, `updated_at` is set to the current time, and the updated application is returned

#### Scenario: Delete an application
- **WHEN** a client calls `delete_application` with an `id` and `confirm: true`
- **THEN** the application is permanently deleted (recorded as a `hard_delete` event in `application_events`) and the tool returns `{ "deleted": true, "id": <id> }`

#### Scenario: Delete without confirmation
- **WHEN** `delete_application` is called without `confirm: true`
- **THEN** the call is rejected and nothing is deleted
