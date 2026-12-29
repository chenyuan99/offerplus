import { clearSignInReturn, readCallbackDestination } from './signInReturn';
import { callbackPath, current, discardAttempt, readAttempt, type Provider, verifierKey } from '../../lib/signInAttempt';
import { authService } from '../../services/authService';

//= openspec/changes/add-apple-web-sign-in/specs/apple-web/spec.md#requirement-callback-integrity
//# Apple callbacks SHALL consume one current tab-bound attempt and return through validated JobGPT or referral routes with dashboard fallback.
//= openspec/changes/add-apple-web-sign-in/specs/apple-web/spec.md#requirement-stale-completion
//# Late or mismatched completions SHALL neither replace the current identity nor consume a newer attempt.
export async function completeProvider(url: URL, signal: AbortSignal): Promise<{ path: string; method?: Provider; status?: string; formView?: 'sign_in' }> {
  const attempt = readAttempt();
  const query = url.searchParams;
  if (!attempt || url.origin !== window.location.origin || url.pathname !== callbackPath(attempt.provider) ||
      query.has('mail') || query.getAll('attempt').length !== 1 || query.get('attempt') !== attempt.id) {
    return { path: '/dashboard' };
  }

  const destination = readCallbackDestination(attempt.id);
  const path = attempt.entry + (destination === '/dashboard' ? '' : '?redirectTo=' + encodeURIComponent(destination));
  const method = attempt.provider;
  const entry = { path, method, formView: attempt.formView === 'sign_in' ? 'sign_in' as const : undefined };
  const failed = { ...entry, status: 'failed' };
  let timer: number | undefined;
  let open = true;
  const verifier = sessionStorage.getItem(verifierKey);
  if (!verifier) return { path: '/dashboard' };
  try {
    // Claim this verifier synchronously. A duplicate callback cannot consume
    // the in-flight exchange or the intent for a different request.
    sessionStorage.removeItem(verifierKey);
    clearSignInReturn();
    if (!current(attempt)) return { ...failed, path: attempt.entry };
    const fragment = new URLSearchParams(url.hash.slice(1));
    const error = query.get('error') || fragment.get('error');
    if (error === 'access_denied' || error === 'user_cancelled_authorize') return { ...entry, status: 'cancelled' };
    const code = query.get('code');
    if (error || !code || url.hash || query.getAll('code').length !== 1) return failed;
    const success = await Promise.race([
      authService.finishProvider(attempt, code, verifier, () => !signal.aborted && open),
      new Promise<boolean>(resolve => {
        timer = window.setTimeout(() => resolve(false), 30_000);
      }),
    ]);
    if (success) return { path: destination };
  } catch {
    // Keep provider diagnostics out of the UI.
  } finally {
    open = false;
    window.clearTimeout(timer);
    if (readAttempt()?.id === attempt.id) discardAttempt();
  }
  return failed;
}
