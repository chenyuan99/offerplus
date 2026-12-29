import { useEffect, useRef } from 'react';
import { FaGithub, FaGoogle } from 'react-icons/fa6';
import { AppleSignIn } from './AppleSignIn';
import { LinkedInSignIn } from './LinkedInSignIn';
import type { SignIn } from './useSignInAttempt';

export function ProviderChoices({ signIn, register = false }: Readonly<{ signIn: SignIn; register?: boolean }>) {
  const group = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (signIn.restore === 'github' || signIn.restore === 'google') {
      group.current?.querySelector<HTMLButtonElement>(`[data-method="${signIn.restore}"]`)?.focus();
    }
  }, [signIn.restore]);
  const linkedin = <LinkedInSignIn signIn={signIn} />;
  return <div ref={group}>
    <AppleSignIn signIn={signIn} />
    {register && linkedin}
    <div className={register ? 'grid gap-3' : 'mt-6 grid grid-cols-2 gap-3'}>
      {(['google', 'github'] as const).map(provider => {
        const Icon = provider === 'google' ? FaGoogle : FaGithub;
        const label = provider === 'google' ? 'Google' : 'GitHub';
        const pending = signIn.pending === provider;
        return <button type="button" key={provider} {...signIn.control(provider)}
          onClick={event => signIn.start(provider, event.currentTarget)}
          className="provider-button flex w-full items-center justify-center gap-2 rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-xs hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#861F41] disabled:opacity-60">
          <Icon aria-hidden="true" className="size-5 shrink-0" />
          <span className={register || pending ? '' : 'sr-only'}>{pending ? signIn.progress : 'Sign in with ' + label}</span>
        </button>;
      })}
    </div>
    {!register && linkedin}
    {(signIn.failed === 'google' || signIn.failed === 'github') &&
      <p className="mt-2 text-sm text-red-700" role="alert">Could not start sign-in. Try again or use another method.</p>}
  </div>;
}
