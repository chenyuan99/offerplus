import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { CooldownTracker } from '../components/CooldownTracker';

//= openspec/changes/add-reapply-page/specs/reapply-page/spec.md#requirement-reapply-page
//# Signed-in users SHALL manage employer cooldowns on a Reapply page reached from the main navigation and the dashboard.
export function Reapply() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const [employer] = useState(() => (typeof state?.employer === 'string' ? state.employer.trim() : ''));

  // Use the employer once, so a reload does not reopen the form.
  useEffect(() => {
    if (state) void navigate('/reapply', { replace: true, state: null });
  }, [navigate, state]);

  return (
    <div className="mx-auto max-w-4xl py-4 sm:py-8">
      <Link to="/dashboard" className="inline-flex min-h-11 items-center text-sm font-medium text-[#861F41] hover:underline">
        ← Applications
      </Link>
      <h1 className="mb-5 text-2xl font-bold tracking-tight text-gray-900 sm:text-4xl">Reapply</h1>
      <CooldownTracker employer={employer} />
    </div>
  );
}
