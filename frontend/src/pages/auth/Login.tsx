import { ProviderChoices } from '../../components/auth/ProviderChoices';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useSignInAttempt } from '../../components/auth/useSignInAttempt';
import { knownDestination } from '../../components/auth/signInReturn';
import { authService } from '../../services/authService';
import { Owlffer } from '../../components/Owlffer';
import { AlertCircle } from 'lucide-react';

//= openspec/changes/integrate-owlffer-discovery/specs/discovery-feedback/spec.md#requirement-account-feedback
//# Login and registration SHALL greet visitors and show mail on the email instructions screen and after a successful login link request.
const Login = () => {
  const [email, setEmail] = useState('');
  const signIn = useSignInAttempt(false);
  const linkSent = signIn.sent;
  const isLoading = signIn.pending === 'email';
  const error = signIn.failed === 'email' ? 'Could not send your login link. Try again.' : null;
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const destination = knownDestination(params.get('redirectTo'));
  const register = destination ? `/register?redirectTo=${encodeURIComponent(destination)}` : '/register';

  //= openspec/changes/improve-jobgpt-workspace/specs/jobgpt-workspace/spec.md#requirement-sign-in-context
  //# Login SHALL describe JobGPT when it is the requested destination, using fixed text.
  const forJobGPT = destination?.startsWith('/jobgpt');

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) =>
    signIn.submit(event, async current => !(await authService.signInWithMagicLink(email, current)).error);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 min-[360px]:px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8">
        <div>
          <div className="flex justify-center">
            <Owlffer mood={linkSent ? 'mail' : 'hello'} size={64} />
          </div>
          <h2 className="mt-4 text-center text-3xl font-extrabold text-gray-900">
            {forJobGPT ? 'Sign in to use JobGPT' : 'Sign in to your account'}
          </h2>
          {forJobGPT && (
            <p className="mt-2 text-center text-sm text-gray-600">
              Draft cover letters and application answers, and prepare for interviews.
            </p>
          )}
          <p className="mt-2 text-center text-sm text-gray-600">
            Or{' '}
            <button
              type="button"
              disabled={!!signIn.pending}
              onClick={() => navigate(register)}
              className="font-medium text-[#861F41] hover:text-[#621531] transition-colors"
            >
              create a new account
            </button>
          </p>
        </div>
        
        <div onPointerDownCapture={event => { if (signIn.pending) event.preventDefault(); }} className="auth-choices mt-8 bg-white py-8 px-4 shadow-sm sm:rounded-lg sm:px-10">
          <span className="sr-only" aria-live="polite" aria-atomic="true">{isLoading ? 'Sending magic link…' : signIn.progress}</span>
          {linkSent && (
            <output className="mb-4 block text-center text-sm text-gray-900">Check your email for the login link.</output>
          )}
          {linkSent && <p className="mb-4 text-center text-sm text-gray-700">Open the link in this browser within 10 minutes.</p>}
          {error && (
            <div role="alert" className="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
              <p className="text-red-800 text-sm">{error}</p>
            </div>
          )}
          
          <form method="post" className="space-y-6" onSubmit={handleSubmit}>
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-gray-700">
                Email address
              </label>
              <div className="mt-1">
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => {
                    signIn.edited();
                    setEmail(e.target.value);
                  }}
                  className="appearance-none block w-full px-3 py-2 border border-gray-300 rounded-md shadow-xs placeholder-gray-400 focus:outline-hidden focus:ring-1 focus:ring-[#861F41] focus:border-[#861F41] sm:text-sm"
                  placeholder="you@example.com"
                  disabled={!!signIn.pending}
                />
              </div>
            </div>

            <div>
              <button
                type="submit"
                {...signIn.control('email')}
                className="w-full flex justify-center py-2 px-4 border border-transparent rounded-md shadow-xs text-sm font-medium text-white bg-[#861F41] hover:bg-[#621531] focus:outline-hidden focus:ring-2 focus:ring-offset-2 focus:ring-[#861F41] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {isLoading ? 'Sending magic link...' : 'Send magic link'}
              </button>
            </div>
          </form>

          <div className="mt-6">
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-gray-300" />
              </div>
              <div className="relative flex justify-center text-sm">
                <span className="px-2 bg-white text-gray-500">Or continue with</span>
              </div>
            </div>

            <ProviderChoices signIn={signIn} />
          </div>
        </div>
      </div>
    </div>
  );
};

export default Login;
