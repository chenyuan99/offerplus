import { ReactNode, useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { OwlfferLoader } from '../OwlfferLoader';

export default function ProtectedRoute({ children }: Readonly<{ children: ReactNode }>) {
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const checkSession = async () => {
      try {
        // First check if we have an active session
        const { data: { session }, error } = await supabase.auth.getSession();
        
        if (error) throw error;
        
        if (!session) {
          // If no session, redirect to login with a return URL
          const redirectTo = encodeURIComponent(location.pathname + location.search);
          navigate(`/login?redirectTo=${redirectTo}`, { replace: true });
        } else {
          // If we have a session, verify the user is still valid
          const { data: { user }, error: userError } = await supabase.auth.getUser();
          
          if (userError || !user) {
            await supabase.auth.signOut();
            navigate('/login', { replace: true });
          } else {
            setLoading(false);
          }
        }
      } catch (error) {
        console.error('Error checking session:', error);
        navigate('/login', { replace: true });
      } finally {
        if (loading) {
          setLoading(false);
        }
      }
    };

    void checkSession();

    // Set up auth state listener
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        navigate('/login', { replace: true });
      }
    });

    return () => {
      subscription?.unsubscribe();
    };
  }, [navigate, location, loading]);

  //= openspec/changes/animate-account-loading/specs/account-loading/spec.md#requirement-sign-in-status
  //# Protected route checks and sign-in callbacks SHALL show a waiting loader with step-specific text until completion.
  if (loading) {
    return (
      <OwlfferLoader
        mood="waiting"
        message="Checking authentication…"
        className="min-h-[60vh] bg-gray-50"
      />
    );
  }

  return <>{children}</>;
}
