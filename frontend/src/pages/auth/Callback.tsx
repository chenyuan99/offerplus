import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { OwlfferLoader } from '../../components/OwlfferLoader';
import { RecoveryForm } from '../../components/auth/RecoveryForm';
import { completeMail, type Recovery } from '../../services/mailAuth';

type State = 'waiting' | 'expired' | 'done' | Recovery;

export default function Callback() {
  const navigate = useNavigate();
  const passwordRoute = useLocation().pathname === '/auth/update-password';
  const [state, setState] = useState<State>('waiting');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    let recovery: Recovery | undefined;
    let timer: number;
    function expire() {
      controller.abort();
      window.clearTimeout(timer);
      recovery?.close();
      recovery = undefined;
      setState(previous => previous === 'done' ? previous : 'expired');
    }
    function check() {
      if (recovery && !recovery.current()) expire();
    }
    timer = window.setTimeout(expire, 30_000);
    window.addEventListener('storage', check);
    window.addEventListener('pagehide', expire);
    queueMicrotask(async () => {
      if (controller.signal.aborted) return;
      const url = new URL(location.href);
      history.replaceState(history.state, '', url.pathname);
      try {
        const result = await completeMail(url, controller.signal);
        window.clearTimeout(timer);
        if (result === 'signed-in') {
          if (!controller.signal.aborted) navigate('/dashboard', { replace: true });
          return;
        }
        if (controller.signal.aborted) return result.close();
        recovery = result;
        if (!result.current()) return expire();
        timer = window.setTimeout(expire, result.expires - Date.now());
        setState(result);
      } catch {
        if (!controller.signal.aborted) expire();
      }
    });
    return () => {
      window.removeEventListener('storage', check);
      window.removeEventListener('pagehide', expire);
      window.clearTimeout(timer);
      controller.abort();
      recovery?.close();
    };
  }, [navigate]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || typeof state === 'string') return;
    const fields = new FormData(event.currentTarget);
    const password = fields.get('password');
    if (typeof password !== 'string' || !password || password !== fields.get('confirmation')) {
      setError('Enter the same new password in both fields.');
      return;
    }
    saving.current = true;
    setBusy(true);
    setError('');
    const result = await state.update(password);
    if (result === 'retry') {
      setError('Could not update your password. Check your new password and try again.');
    } else {
      state.close();
      setState(result);
    }
    setBusy(false);
    saving.current = false;
  }

  //= openspec/changes/animate-account-loading/specs/account-loading/spec.md#requirement-sign-in-status
  //# Protected route checks and sign-in callbacks SHALL show a waiting loader with step-specific text until completion.
  if (state === 'waiting') {
    return <OwlfferLoader mood="waiting" message={passwordRoute ? 'Checking your reset link…' : 'Signing you in…'} className="min-h-[60vh] bg-gray-50" />;
  }

  const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#861F41]';
  return <div className="mx-auto my-12 max-w-md space-y-5 rounded-lg bg-white p-5 text-gray-900 shadow-sm">
    {typeof state === 'string' ? <>
      {state === 'done'
        ? <output>Password updated. Sign in with your new password.</output>
        : <p role="alert">This link is no longer valid. Request a new link or sign in again.</p>}
      <Link to={passwordRoute ? '/register' : '/login'} state={passwordRoute ? { formView: 'sign_in' } : undefined} replace
        className={'inline-block py-3 text-[#861F41] underline ' + focus}>
        {passwordRoute ? 'Sign in with a password or request a reset' : 'Back to sign in'}
      </Link>
    </> : <>
      <h1 className="text-2xl font-bold">Choose a new password</h1>
      <RecoveryForm busy={busy} error={error} onSubmit={submit}
        onCancel={() => { state.close(); navigate('/login', { replace: true }); }} />
    </>}
  </div>;
}
