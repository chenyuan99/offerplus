// deno-lint-ignore no-import-prefix -- Supabase Edge Functions resolve the JSR import.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { createOpenAITailorProvider, handleTailorRequest } from './handler.ts';

Deno.serve((req) =>
  handleTailorRequest(req, {
    authenticate: async (authorization) => {
      const client = createClient(
        Deno.env.get('SUPABASE_URL') ?? '',
        Deno.env.get('SUPABASE_ANON_KEY') ?? '',
        { global: { headers: { Authorization: authorization } } },
      );
      const { data: { user }, error } = await client.auth.getUser();
      return Boolean(user && !error);
    },
    suggest: createOpenAITailorProvider(Deno.env.get('OPENAI_API_KEY')),
  })
);
