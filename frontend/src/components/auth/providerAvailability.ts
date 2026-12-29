export async function isEnabled(signal: AbortSignal, provider: 'linkedin_oidc' | 'apple') {
  const url = new URL('/auth/v1/settings', import.meta.env.NEXT_PUBLIC_SUPABASE_URL);
  const response = await fetch(url, {
    headers: { apikey: import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY },
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal,
  });
  if (!response.ok) return false;
  const settings = await response.json();
  return settings?.external?.[provider] === true;
}
