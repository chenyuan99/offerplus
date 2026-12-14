import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authService } from '../../services/authService';
import { OwlfferLoader } from '../../components/OwlfferLoader';

const AuthCallback = () => {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const handleAuth = async () => {
      try {
        const supabase = authService.getSupabaseClient();
        // Parse hash fragment (OAuth tokens are in #access_token=...)
        const hash = window.location.hash.substring(1);
        const params = new URLSearchParams(hash);
        const accessToken = params.get('access_token');
        const refreshToken = params.get('refresh_token');
        const type = params.get('type');
        const next = params.get('next') || '/dashboard';

        if (type === 'signup') {
          // Handle new user signup flow if needed
          navigate('/onboarding');
          return;
        }


        if (accessToken && refreshToken) {
          // Set the session in the client
          const { error: sessionError } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });

          if (sessionError) throw sessionError;

          // Get the user to ensure the session is set
          const { data: { user }, error: userError } = await supabase.auth.getUser();
          if (userError || !user) throw new Error('Failed to get user after authentication');

          // Redirect to the intended page or home
          navigate(next);
        } else {
          throw new Error('Missing authentication tokens');
        }
      } catch (error) {
        console.error('Authentication error:', error);
        setError(error instanceof Error ? error.message : 'Failed to authenticate');
      } finally {
        setIsLoading(false);
      }
    };

    void handleAuth();
  }, [navigate]);

  //= openspec/changes/animate-account-loading/specs/account-loading/spec.md#requirement-sign-in-status
  //# Protected route checks and sign-in callbacks SHALL show a waiting loader with step-specific text until completion.
  if (isLoading) {
    return (
      <OwlfferLoader
        mood="waiting"
        message="Signing you in…"
        className="min-h-[60vh] bg-gray-50"
      />
    );
  }


  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
        <div className="max-w-md w-full bg-white p-8 rounded-lg shadow-md text-center">
          <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-red-100">
            <svg aria-hidden="true"
              className="h-6 w-6 text-red-600"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </div>
          <h2 className="mt-3 text-lg font-medium text-gray-900">Authentication Error</h2>
          <p className="mt-2 text-sm text-gray-500">{error}</p>
          <div className="mt-6">
            <button
              onClick={() => navigate('/login')}
              className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md shadow-xs text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-hidden focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500"
            >
              Back to Login
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};

export default AuthCallback;
