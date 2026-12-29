import { useState, type FormEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { authService } from '../../services/authService';
import { ProviderChoices } from './ProviderChoices';
import { useSignInAttempt } from './useSignInAttempt';

const guidance = {
  sign_up: 'Check your email address and try a longer password. If you signed up before, use your original sign-in method.',
  sign_in: 'Check your email address and password. You can also reset your password or try your original sign-in method.',
  forgotten_password: 'Check your email address and try again in a few minutes.',
};

const views = {
  sign_up: ['Sign up', 'Signing up…', 'Check your email for the confirmation link. Open it in this browser within 10 minutes.'],
  sign_in: ['Sign in', 'Signing in…', 'Signed in.'],
  forgotten_password: ['Send reset instructions', 'Sending instructions…', 'Check your email for reset instructions. Open the link in this browser within 10 minutes.'],
};
type View = keyof typeof views;

export default function Auth({ view = 'sign_in', onBusy }: Readonly<{ view?: View; onBusy?: (busy: boolean) => void }>) {
  const { state } = useLocation();
  const [mode, setMode] = useState<View>(state?.formView === 'sign_in' ? 'sign_in' : view);
  const signIn = useSignInAttempt(true, onBusy, mode === 'sign_in' ? mode : undefined);
  const [action, progress, confirmation] = views[mode];
  const busy = !!signIn.pending;
  const emailPending = signIn.pending === 'email';

  function submit(event: FormEvent<HTMLFormElement>) {
    const fields = new FormData(event.currentTarget);
    const email = fields.get('email');
    const password = fields.get('password');
    void signIn.submit(event, async current => {
      if (typeof email !== 'string') return false;
      if (mode === 'forgotten_password') return !(await authService.resetPassword(email, current)).error;
      if (typeof password !== 'string') return false;
      return authService.submitPassword(mode, { email, password }, current);
    });
  }

  function change(next: View, label: string) {
    return <button type="button" disabled={busy} className="block underline text-[#861F41] py-2"
      onClick={() => { signIn.edited(); setMode(next); }}>{label}</button>;
  }

  const input = 'mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-gray-900 focus:ring-2 focus:ring-[#861F41]';
  return <div className="auth-container auth-choices text-sm" onPointerDownCapture={event => { if (busy) event.preventDefault(); }}>
    <span className="sr-only" aria-live="polite" aria-atomic="true">{emailPending ? progress : signIn.progress}</span>
    <ProviderChoices register signIn={signIn} />
    <form method="post" aria-label="Registration" className="mt-6 space-y-4 border-t border-gray-300 pt-5" onSubmit={submit} onChange={signIn.edited}>
      <label className="block font-medium text-gray-700">
        <span>Email address</span>
        <input required disabled={busy} type="email" name="email" autoComplete="email" className={input} />
      </label>
      {mode !== 'forgotten_password' && <label className="block font-medium text-gray-700">
        <span>Password</span>
        <input required disabled={busy} type="password" name="password"
          autoComplete={mode === 'sign_in' ? 'current-password' : 'new-password'} className={input} />
      </label>}
      <button type="submit" {...signIn.control('email')}
        className="min-h-11 w-full rounded-md bg-[#861F41] px-3 py-2 font-medium text-white hover:bg-[#621531] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#861F41] disabled:opacity-60">
        {emailPending ? progress : action}
      </button>
      {signIn.failed === 'email' && <p role="alert" className="text-red-700">{guidance[mode]}</p>}
      {signIn.sent && <output className="block text-gray-700">{confirmation}</output>}
    </form>
    <div className="mt-3">
      {mode === 'sign_in' && change('forgotten_password', 'Forgot your password?')}
      {mode === 'sign_in' ? change('sign_up', 'Create a new account') : change('sign_in', 'Sign in with a password')}
    </div>
  </div>;
}
