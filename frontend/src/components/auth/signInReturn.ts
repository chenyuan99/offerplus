import { useEffect, useMemo } from 'react';

// Record a short-lived intent for a known page. Never store an arbitrary redirect, contact or token.
const key = 'offerplus.signInReturn';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const jobGPTParams: Record<string, RegExp> = {
  applicationId: /^\d{1,15}$/,
  savedJobId: uuid,
  versionId: uuid,
  prepare: /^1$/,
};

//= openspec/changes/improve-jobgpt-workspace/specs/jobgpt-workspace/spec.md#requirement-sign-in-return
//# Provider sign-in SHALL return to a requested JobGPT or referral page using a fixed list of destinations, validated identifiers and a short-lived tab-local record.
export function knownDestination(redirectTo: string | null): string | null {
  if (redirectTo === '/referrals') return redirectTo;
  const [path, query = ''] = (redirectTo ?? '').split('?', 2);
  if (path !== '/jobgpt') return null;
  const requested = new URLSearchParams(query);
  const kept = new URLSearchParams();
  for (const [name, pattern] of Object.entries(jobGPTParams)) {
    const value = requested.get(name);
    if (value && pattern.test(value)) kept.set(name, value);
  }
  return kept.size ? `/jobgpt?${kept}` : '/jobgpt';
}

export function clearSignInReturn() {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // Storage can be unavailable in private browsing.
  }
}

export function rememberSignInReturn(redirectTo: string | null) {
  clearSignInReturn();
  const path = knownDestination(redirectTo);
  if (!path) return;
  try {
    sessionStorage.setItem(key, JSON.stringify({ path, expires: Date.now() + 10 * 60 * 1000 }));
  } catch {
    // The normal dashboard destination still works.
  }
}

export function readCallbackDestination() {
  if (window.location.pathname === '/auth/callback') {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null');
      if (saved?.expires > Date.now() && typeof saved.path === 'string') {
        return knownDestination(saved.path) ?? '/dashboard';
      }
    } catch {
      return '/dashboard';
    }
  }
  return '/dashboard';
}

export function useCallbackDestination() {
  const destination = useMemo(() => readCallbackDestination(), []);
  useEffect(clearSignInReturn, []);
  return destination;
}
