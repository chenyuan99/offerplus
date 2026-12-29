// Keep the verifier in this tab. Rotate the generation on account boundaries.
const key = 'offerplus.providerAttempt';
const generationKey = 'offerplus.authGeneration';
export const generation = () => localStorage.getItem(generationKey);
export const mailRecord = (id: string) => 'offerplus.mail.' + id;
export const mailStorage = (id: string) => 'sb-mail-' + id;
export function clearMail(id: string) {
  localStorage.removeItem(mailRecord(id));
  localStorage.removeItem(mailStorage(id) + '-code-verifier');
}

export const verifierKey = 'offerplus.provider.pkce';
export const appleEnabled = () => import.meta.env.NEXT_PUBLIC_APPLE_WEB === 'true';
export const providerLabels = {
  apple: 'Apple', linkedin_oidc: 'LinkedIn', google: 'Google', github: 'GitHub',
} as const;
export type Provider = keyof typeof providerLabels;

export function callbackPath(provider: Provider) {
  return provider === 'apple' ? '/auth/apple' : '/auth/callback';
}

export function providerReturn(url: URL) {
  return /^\/auth\/apple\/*$/i.test(url.pathname) ||
    (/^\/auth\/callback\/*$/i.test(url.pathname) && url.searchParams.has('attempt'));
}

export interface Attempt {
  id: string;
  provider: Provider;
  entry: '/login' | '/register';
  expires: number;
  generation: string | null;
  formView?: 'sign_in';
}

export function beginAttempt(register: boolean, provider: Provider = 'apple', formView?: Attempt['formView']): Attempt {
  const attempt: Attempt = {
    id: crypto.randomUUID(), provider,
    formView: register && formView === 'sign_in' ? 'sign_in' : undefined,
    entry: register ? '/register' : '/login',
    generation: localStorage.getItem(generationKey),
    expires: Date.now() + 600_000,
  };
  sessionStorage.setItem(key, JSON.stringify(attempt));
  return attempt;
}

export function readAttempt(): Attempt | null {
  try {
    const attempt = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (typeof attempt?.id === 'string' && attempt.id &&
        Object.prototype.hasOwnProperty.call(providerLabels, attempt.provider) &&
        (attempt.entry === '/login' || attempt.entry === '/register')) return attempt;
  } catch {
    // A missing or malformed attempt cannot authorize a callback.
  }
  return null;
}

export function current(attempt: Attempt) {
  return (attempt.provider !== 'apple' || appleEnabled()) &&
    readAttempt()?.id === attempt.id && Number.isSafeInteger(attempt.expires) &&
    attempt.expires > Date.now() && attempt.expires <= Date.now() + 600_000 &&
    localStorage.getItem(generationKey) === attempt.generation;
}

// Serialize only generation changes and the final guarded write. Never
// hold a browser lock over an auth request or an account switch.
export function atSessionBoundary<T>(work: () => T) {
  return navigator.locks ? navigator.locks.request('offerplus.session', work) : work();
}

export function accountChanged() {
  discardAttempt();
  try {
    const previous = generation();
    const id = crypto.randomUUID();
    localStorage.setItem(generationKey, id);
    if (previous) clearMail(previous);
    return id;
  } catch {
    // A blocked storage area cannot authorize a cross-tab attempt.
  }
}

export function discardAttempt() {
  try {
    sessionStorage.removeItem(key);
    sessionStorage.removeItem(verifierKey);
  } catch {
    // Storage blocked.
  }
}

// Recheck ownership at the synchronous write because setSession fetches the
// user first. A superseded exchange must not overwrite a newer account.
let guard: ((value: string) => boolean) | undefined;
export async function guardedCommit<T>(allowed: (value: string) => boolean, commit: () => Promise<T>) {
  if (guard) throw new Error('Sign-in in progress');
  guard = allowed;
  try {
    return await commit();
  } finally {
    guard = undefined;
  }
}

export const callbackStorage = {
  getItem: (name: string) => localStorage.getItem(name),
  removeItem: (name: string) => localStorage.removeItem(name),
  setItem(name: string, value: string) {
    const allowed = guard;
    if (!allowed) return localStorage.setItem(name, value);
    return atSessionBoundary(() => {
      if (!allowed(value) || localStorage.getItem(name)) throw new Error('Sign-in superseded');
      localStorage.setItem(name, value);
    });
  },
};
