import { AuthClient, type Session } from '@supabase/supabase-js';
import { accountChanged, atSessionBoundary, clearMail, generation, guardedCommit, mailRecord, mailStorage } from '../lib/signInAttempt';
import { rememberMethod } from '../lib/sessionMethod';
import { supabase } from '../lib/supabase';

type Purpose = 'login' | 'signup' | 'recovery';
const lifetime = 10 * 60_000;
const pathFor = (purpose: Purpose) => purpose === 'recovery' ? '/auth/update-password' : '/auth/callback';

function requireCurrent(valid: boolean) {
  if (!valid) throw new Error('This link is no longer valid.');
}

async function signedOut() {
  const { data, error } = await supabase.auth.getSession();
  return !error && !data.session;
}

// persistSession:false prevents even a temporary SDK broadcast. Share only
// the SDK's own PKCE verifier slot across tabs, never its session storage.
function mailClient(id: string, current: () => boolean, signal?: AbortSignal) {
  const apikey = import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const storageKey = mailStorage(id);
  const verifier = storageKey + '-code-verifier';
  class MailClient extends AuthClient {
    constructor() {
      super({
        url: import.meta.env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, '') + '/auth/v1',
        headers: { apikey, Authorization: 'Bearer ' + apikey },
        storageKey, flowType: 'pkce', persistSession: false, detectSessionInUrl: false,
        autoRefreshToken: false, skipAutoInitialize: true,
        fetch: (input, init) => {
          // Never refresh an expired recovery into a new session.
          requireCurrent(current() && !String(input).includes('grant_type=refresh_token'));
          return fetch(input, { ...init, signal, referrerPolicy: 'no-referrer' });
        },
      });
      const memory = this.storage;
      this.storage = {
        getItem: name => name === verifier ? localStorage.getItem(name) : memory.getItem(name),
        removeItem: name => name === verifier ? localStorage.removeItem(name) : memory.removeItem(name),
        setItem(name, value) {
          requireCurrent(current());
          if (name === verifier) localStorage.setItem(name, value);
          else return memory.setItem(name, value);
        },
      };
    }
  }
  return new MailClient();
}

export async function publishEmail(session: Session, current: () => boolean) {
  if (!current() || !await signedOut() || !current()) return false;
  const owner = session.user.id;
  const result = await guardedCommit(
    value => current() && !!owner && JSON.parse(value)?.user?.id === owner,
    () => supabase.auth.setSession(session),
  );
  if (result.error || result.data.session?.user.id !== owner) return false;
  rememberMethod(result.data.session, 'email');
  return true;
}

export async function requestMail(purpose: Purpose, email: string, active?: () => boolean, password?: string) {
  const id = active ? generation() : await atSessionBoundary(accountChanged);
  if (!id || !crypto.subtle || !navigator.locks) throw new Error('Email sign-in unavailable');
  const expires = Date.now() + lifetime;
  const current = () => (active?.() ?? true) && generation() === id && Date.now() < expires;
  const redirectTo = location.origin + pathFor(purpose) + '?mail=' + id;
  const auth = mailClient(id, current);
  let pending = false;
  try {
    requireCurrent(await signedOut() && current());
    const sent = () => {
      localStorage.setItem(mailRecord(id), JSON.stringify({ purpose, expires }));
      pending = true;
    };
    if (purpose === 'signup') {
      if (!password) throw new Error('Missing password');
      const result = await auth.signUp({ email, password, options: { emailRedirectTo: redirectTo } });
      requireCurrent(current());
      if (result.error) return result;
      if (result.data.session) {
        requireCurrent(await publishEmail(result.data.session, current));
        return result;
      }
      sent();
      return result;
    }
    const result = purpose === 'recovery'
      ? await auth.resetPasswordForEmail(email, { redirectTo })
      : await auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo } });
    requireCurrent(current());
    if (!result.error) sent();
    return result;
  } finally {
    if (!pending) clearMail(id);
    await auth.dispose();
  }
}

export interface Recovery {
  expires: number;
  current: () => boolean;
  update: (password: string) => Promise<'done' | 'retry' | 'expired'>;
  close: () => void;
}

//= openspec/changes/add-apple-web-sign-in/specs/apple-web/spec.md#requirement-current-mail-return
//# Only a verified, unexpired email sign-in or confirmation for the latest browser attempt SHALL publish a session, once, including in a new tab.
export async function completeMail(url: URL, signal: AbortSignal): Promise<Recovery | 'signed-in'> {
  const id = url.searchParams.get('mail');
  const code = url.searchParams.get('code');
  if (!id || !code?.trim() || url.origin !== location.origin || url.hash || url.searchParams.size !== 2 ||
      !navigator.locks || !await signedOut()) throw new Error('Invalid link');
  const { purpose, expires } = await atSessionBoundary(() => {
    requireCurrent(!signal.aborted && id === generation());
    const record = JSON.parse(localStorage.getItem(mailRecord(id)) ?? 'null');
    requireCurrent(['login', 'signup', 'recovery'].includes(record?.purpose) &&
      url.pathname === pathFor(record.purpose));
    localStorage.removeItem(mailRecord(id));
    return record as { purpose: Purpose; expires: number };
  });
  let deadline = expires;
  let closed = false;
  const current = () => !closed && !signal.aborted && id === generation() &&
    Number.isSafeInteger(deadline) && deadline > Date.now() && deadline <= Date.now() + lifetime;
  const auth = mailClient(id, current, signal);
  const close = () => { closed = true; void auth.dispose(); };
  let keep = false;
  try {
    requireCurrent(current());
    const { data, error } = await auth.exchangeCodeForSession(code);
    const session = data.session;
    if (error || !session?.expires_at || !data.user?.id || data.user.id !== session.user.id ||
        !('redirectType' in data) || data.redirectType !== (purpose === 'recovery' ? 'recovery' : null)) throw new Error('Invalid exchange');
    deadline = Math.min(deadline, session.expires_at * 1000);
    requireCurrent(current());
    const verified = await auth.getUser(session.access_token);
    const owner = verified.data.user?.id;
    requireCurrent(!verified.error && owner === data.user.id && await signedOut() && current());
    if (purpose !== 'recovery') {
      requireCurrent(await publishEmail(session, current));
      return 'signed-in';
    }

    //= openspec/changes/add-apple-web-sign-in/specs/apple-web/spec.md#requirement-isolated-password-recovery
    //# Only a current verified recovery link SHALL allow an explicit password update for its verified owner without publishing a shared session.
    keep = true;
    let updating = false;
    return {
      expires: deadline, current, close,
      async update(password) {
        if (updating || !current()) return 'expired';
        updating = true;
        try {
          if (!await signedOut() || !current()) return 'expired';
          const result = await auth.updateUser({ password });
          if (!current() || [401, 403].includes(result.error?.status ?? 0)) return 'expired';
          if (result.error) return 'retry';
          close();
          return result.data.user?.id === owner ? 'done' : 'expired';
        } catch {
          return current() ? 'retry' : 'expired';
        } finally {
          updating = false;
        }
      },
    };
  } finally {
    clearMail(id);
    if (!keep) close();
  }
}
