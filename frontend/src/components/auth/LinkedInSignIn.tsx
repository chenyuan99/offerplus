import { useEffect, useState } from 'react';
import { FaLinkedin } from 'react-icons/fa6';
import { useSearchParams } from 'react-router-dom';
import { authService } from '../../services/authService';
import { clearReferralReturn, rememberReferralReturn } from './referralReturn';

async function isEnabled(signal: AbortSignal) {
  const url = new URL('/auth/v1/settings', import.meta.env.NEXT_PUBLIC_SUPABASE_URL);
  const response = await fetch(url, {
    headers: { apikey: import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY },
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal,
  });
  if (!response.ok) return false;
  const settings = await response.json();
  return settings?.external?.linkedin_oidc === true;
}

//= openspec/changes/add-linkedin-login/specs/linkedin-login/spec.md#requirement-linkedin-sign-in
//# Login and registration SHALL support LinkedIn through Supabase OpenID Connect.
export function LinkedInSignIn() {
  const [enabled, setEnabled] = useState(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [params] = useSearchParams();

  useEffect(() => {
    const controller = new AbortController();
    void isEnabled(controller.signal).then(available => {
      if (!controller.signal.aborted) setEnabled(available);
    }).catch(() => {
      // Leave other sign-in methods available when provider discovery fails.
    });
    function onReturn() {
      clearReferralReturn();
      setPending(false);
    }
    window.addEventListener('pageshow', onReturn);
    return () => {
      controller.abort();
      window.removeEventListener('pageshow', onReturn);
    };
  }, []);

  async function signIn() {
    setPending(true);
    setFailed(false);
    rememberReferralReturn(params.get('redirectTo'));
    const { data, error } = await authService.signInWithProvider('linkedin_oidc');
    if (error || !data?.url) {
      clearReferralReturn();
      setPending(false);
      setFailed(true);
    }
  }

  if (!enabled) return null;
  return (
    <div className="my-3">
      <button type="button" onClick={signIn} disabled={pending}
        className="flex w-full items-center justify-center gap-2 rounded-md bg-[#0A66C2] px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-[#084f96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A66C2] disabled:opacity-60">
        <FaLinkedin aria-hidden="true" className="size-5" />
        {pending ? 'Opening LinkedIn…' : 'Continue with LinkedIn'}
      </button>
      {failed && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          Could not start LinkedIn sign-in. Try again or use another method.
        </p>
      )}
    </div>
  );
}
