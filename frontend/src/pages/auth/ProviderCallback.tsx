import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { OwlfferLoader } from '../../components/OwlfferLoader';
import { completeProvider } from '../../components/auth/completeProvider';

export default function ProviderCallback() {
  const navigate = useNavigate();
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(async () => {
      if (controller.signal.aborted) return;
      const url = new URL(window.location.href);
      window.history.replaceState(window.history.state, '', url.pathname);
      const result = await completeProvider(url, controller.signal).catch(() => ({ path: '/login' }));
      if (!controller.signal.aborted) navigate(result.path, { replace: true, state: result });
    });
    return () => controller.abort();
  }, [navigate]);
  return <OwlfferLoader mood="waiting" message="Signing you in…" className="min-h-[60vh]" />;
}
