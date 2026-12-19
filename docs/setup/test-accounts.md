# Local test accounts

Use a development Supabase project with synthetic data. Each developer should create their own account.

1. [Start the frontend](../../frontend/README.md#getting-started) and open the local URL printed by Vite.
2. Visit `/register`, enter an email address you control and choose a unique password.
3. Confirm the email if the project requires it, then sign in at `/login`.
4. Open the dashboard or `/jobgpt`. Use fictional employers and sample resume text.

If registration is disabled, a project administrator can create a user in Supabase under **Authentication → Users**. For sign-in errors, check the project's URL, email confirmation and allowed redirect URLs. Restart Vite after changing local configuration.

JobGPT needs the `jobgpt-prompt` Edge Function with its server-side `OPENAI_API_KEY`. Keep passwords, tokens and provider keys out of client configuration and documentation.
