import { restFromEnv } from '../_shared/agent/rest.ts'
import { handle } from './handler.ts'

const rest = restFromEnv()

const redirects = (Deno.env.get('CHROME_REDIRECTS') ?? '').split(',').map(x => x.trim()).filter(Boolean)
async function user(token: string) {
  if (!token) return null
  const response = await fetch(Deno.env.get('SUPABASE_URL') + '/auth/v1/user', {
    headers: { apikey: Deno.env.get('SUPABASE_ANON_KEY')!, Authorization: 'Bearer ' + token }
  })
  return response.ok ? (await response.json()).id : null
}
Deno.serve(req => handle(req, rest, { redirects, user }))
