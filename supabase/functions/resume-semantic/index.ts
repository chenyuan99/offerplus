import { createClient } from 'jsr:@supabase/supabase-js@2';
import { createOpenAIProvider, handleSemanticRequest } from './handler.ts';

Deno.serve((req) =>
  handleSemanticRequest(req, {
    authenticate: async (authorization) => {
      const client = createClient(
        Deno.env.get('SUPABASE_URL') ?? '',
        Deno.env.get('SUPABASE_ANON_KEY') ?? '',
        { global: { headers: { Authorization: authorization } } },
      );
      const { data: { user }, error } = await client.auth.getUser();
      return Boolean(user && !error);
    },
    embed: createOpenAIProvider(Deno.env.get('OPENAI_API_KEY')),
  })
);
