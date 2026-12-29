import { useEffect, useRef, useState } from 'react';
import { FaApple } from 'react-icons/fa6';
import { appleEnabled } from '../../lib/signInAttempt';
import { isEnabled } from './providerAvailability';
import type { SignIn } from './useSignInAttempt';

type Status = 'idle' | 'pending' | 'cancelled' | 'failed';

//= openspec/changes/add-apple-web-sign-in/specs/apple-web/spec.md#requirement-accessible-entry
//# Apple controls SHALL provide keyboard activation, visible focus and readable matching provider targets in both themes at 200% zoom.
export function AppleButton({ status, onClick, disabled }: Readonly<{
  status: Status; onClick: (button: HTMLButtonElement) => void; disabled?: boolean;
}>) {
  const button = useRef<HTMLButtonElement>(null);
  const pending = status === 'pending';
  useEffect(() => {
    if (status === 'cancelled' || status === 'failed') button.current?.focus();
  }, [status]);

  return <div className="my-3">
    <button type="button" ref={button} onClick={event => onClick(event.currentTarget)}
      disabled={disabled} aria-disabled={pending || !!disabled} aria-busy={pending} data-method="apple"
      className="apple-sign-in provider-button flex w-full items-center justify-center gap-2 rounded-md px-4 py-2.5 text-sm font-medium shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#861F41] disabled:opacity-60">
      <FaApple aria-hidden="true" className="size-5 shrink-0" />
      {pending ? 'Opening Apple…' : 'Continue with Apple'}
    </button>
    {status === 'failed' && <p role="alert" className="mt-2 text-sm text-red-700">
      Could not sign in with Apple. Try again or use another method.
    </p>}
  </div>;
}

//= openspec/changes/add-apple-web-sign-in/specs/apple-web/spec.md#requirement-provider-availability
//# Both web entry screens SHALL offer Apple first only when rollout and Supabase Apple availability are enabled.
export function AppleSignIn({ signIn }: Readonly<{ signIn: SignIn }>) {
  const [enabled, setEnabled] = useState<boolean>();
  useEffect(() => {
    if (!appleEnabled()) return;
    const controller = new AbortController();
    void isEnabled(controller.signal, 'apple').catch(() => false).then(available => {
      if (!controller.signal.aborted) setEnabled(available);
    });
    return () => controller.abort();
  }, []);

  if (!enabled) return enabled === false && signIn.failed === 'apple'
    ? <p role="alert">Could not sign in with Apple. Try another method.</p> : null;
  let status: Status = 'idle';
  if (signIn.pending === 'apple') status = 'pending';
  else if (signIn.failed === 'apple') status = 'failed';
  else if (signIn.restore === 'apple') status = 'cancelled';
  return <AppleButton status={status} disabled={signIn.control('apple').disabled}
    onClick={button => signIn.start('apple', button)} />;
}
