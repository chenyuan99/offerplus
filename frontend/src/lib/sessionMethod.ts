import type { Session, User } from '@supabase/supabase-js';
import { providerLabels, type Provider } from './signInAttempt';

const key = 'offerplus.sessionMethod';
type Method = Provider | 'email';

// Use the stable session ID for correlation only. Authentication comes from
// Supabase setSession / getUser with the same token, never a decoded claim.
export function sessionId(session: Session) {
  try {
    const payload = session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const id = JSON.parse(atob(payload)).session_id;
    return typeof id === 'string' && id ? id : null;
  } catch {
    return null;
  }
}

export function rememberMethod(session: Session, method: Method) {
  try {
    const id = sessionId(session);
    if (id) localStorage.setItem(key, JSON.stringify({ id, method, owner: session.user.id }));
  } catch {
    // Missing session evidence leaves the email as the only account clue.
  }
}

export function forgetMethod() {
  try { localStorage.removeItem(key); } catch { /* Storage blocked. */ }
}

export function verifiedMethod(session: Session, user: User) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (!saved?.id || saved.id !== sessionId(session) || saved.owner !== user.id ||
        session.user.id !== user.id) return;
    if (saved.method === 'email') return 'Email';
    if (!Object.prototype.hasOwnProperty.call(providerLabels, saved.method)) return;
    if (user.identities?.some(identity => identity.user_id === user.id && identity.provider === saved.method)) {
      return providerLabels[saved.method as Provider];
    }
  } catch {
    // Do not guess from the signup provider, linked methods or email domain.
  }
}
