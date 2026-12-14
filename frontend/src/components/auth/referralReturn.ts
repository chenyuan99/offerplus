import { useEffect, useMemo } from 'react';

// Only record a short-lived intent. Never store an arbitrary redirect, contact or token.
const key = 'offerplus.linkedin.referralReturn';

export function clearReferralReturn() {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // Storage can be unavailable in private browsing.
  }
}

export function rememberReferralReturn(redirectTo: string | null) {
  clearReferralReturn();
  if (redirectTo !== '/referrals') return;
  try {
    sessionStorage.setItem(key, String(Date.now() + 10 * 60 * 1000));
  } catch {
    // The normal dashboard destination still works.
  }
}

export function readCallbackDestination() {
  if (window.location.pathname === '/auth/callback') {
    try {
      if (Number(sessionStorage.getItem(key)) > Date.now()) return '/referrals';
    } catch {
      return '/dashboard';
    }
  }
  return '/dashboard';
}

export function useCallbackDestination() {
  const destination = useMemo(readCallbackDestination, []);
  useEffect(clearReferralReturn, []);
  return destination;
}
