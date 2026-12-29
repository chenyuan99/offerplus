import { sessionId, verifiedMethod } from '../../lib/sessionMethod';
import { VerifiedOwner } from './verifiedOwner';
import { ReactNode, useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { OwlfferLoader } from '../OwlfferLoader';

export default function ProtectedRoute({ children }: Readonly<{ children: ReactNode }>) {
  const [owner, setOwner] = useState<{ id: string; email?: string; method?: string }>();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    let live = true;
    let revision = 0;
    let verified: string | undefined;
    let verifiedSession: string | null;
    const checkSession = async () => {
      const request = ++revision;
      try {
        const { data: { session }, error } = await supabase.auth.getSession();
        if (request !== revision) return;
        if (error || !session) {
          setOwner(undefined);
          const redirectTo = encodeURIComponent(location.pathname + location.search);
          navigate(`/login?redirectTo=${redirectTo}`, { replace: true });
          return;
        }
        const { data: { user }, error: userError } = await supabase.auth.getUser(session.access_token);
        if (request !== revision) return;
        if (userError || !user || session.user.id !== user.id) {
          setOwner(undefined);
          if (!user) await supabase.auth.signOut();
          if (request === revision) navigate('/login', { replace: true });
          return;
        }
        verified = user.id;
        verifiedSession = sessionId(session);
        setOwner({ id: user.id, email: user.email, method: verifiedMethod(session, user) });
      } catch {
        if (request === revision) {
          setOwner(undefined);
          navigate('/login', { replace: true });
        }
      }
    };

    void checkSession();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'INITIAL_SESSION' || (event !== 'USER_UPDATED' && session && session.user.id === verified && sessionId(session) === verifiedSession)) return;
      revision++;
      verified = undefined;
      setOwner(undefined);
      if (session) queueMicrotask(() => { if (live) void checkSession(); });
      else navigate('/login', { replace: true });
    });
    return () => {
      live = false;
      revision++;
      subscription.unsubscribe();
    };
  }, [navigate, location]);

  //= openspec/changes/animate-account-loading/specs/account-loading/spec.md#requirement-sign-in-status
  //# Protected route checks and sign-in callbacks SHALL show a waiting loader with step-specific text until completion.
  if (!owner) {
    return (
      <OwlfferLoader
        mood="waiting"
        message="Checking authentication…"
        className="min-h-[60vh] bg-gray-50"
      />
    );
  }

  return <VerifiedOwner.Provider key={owner.id} value={owner}>{children}</VerifiedOwner.Provider>;
}
