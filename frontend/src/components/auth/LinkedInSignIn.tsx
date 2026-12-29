import { isEnabled } from './providerAvailability';
import { useEffect, useRef, useState } from 'react';
import { FaLinkedin } from 'react-icons/fa6';
import type { SignIn } from './useSignInAttempt';

//= openspec/changes/add-linkedin-login/specs/linkedin-login/spec.md#requirement-linkedin-sign-in
//# Login and registration SHALL support LinkedIn through Supabase OpenID Connect.
export function LinkedInSignIn({ signIn }: Readonly<{ signIn: SignIn }>) {
  const [enabled, setEnabled] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    void isEnabled(controller.signal, 'linkedin_oidc').catch(() => false).then(available => {
      if (!controller.signal.aborted) setEnabled(available);
    });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (enabled && signIn.restore === 'linkedin_oidc') button.current?.focus();
  }, [enabled, signIn.restore]);

  if (!enabled) return null;
  return (
    <div className="my-3">
      <button type="button" ref={button} {...signIn.control('linkedin_oidc')}
        onClick={event => signIn.start('linkedin_oidc', event.currentTarget)}
        className="provider-button flex w-full items-center justify-center gap-2 rounded-md bg-[#0A66C2] px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-[#084f96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#861F41] disabled:opacity-60">
        <FaLinkedin aria-hidden="true" className="size-5 shrink-0" />
        {signIn.pending === 'linkedin_oidc' ? signIn.progress : 'Continue with LinkedIn'}
      </button>
      {signIn.failed === 'linkedin_oidc' && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          Could not start LinkedIn sign-in. Try again or use another method.
        </p>
      )}
    </div>
  );
}
