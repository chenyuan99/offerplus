import { useEffect, useState } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { X } from 'lucide-react';
import { Owlffer } from './Owlffer';

//= openspec/changes/integrate-owlffer-web/specs/website-mascot/spec.md#requirement-save-feedback
//# The tracker SHALL acknowledge a successful new application with a wink and show a dismissible celebration only on a confirmed edit into offer status.
export function ApplicationNotice() {
  const { state } = useLocation();
  // Reload and back/forward restore location state but aren't fresh saves.
  const notice = useNavigationType() === 'PUSH' ? state?.notice : null;
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (notice !== 'saved') return;
    const timer = window.setTimeout(() => setDismissed(true), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  if (dismissed || (notice !== 'saved' && notice !== 'offer')) return null;
  const offer = notice === 'offer';
  return (
    <div className="mb-5 flex items-center gap-3 rounded-lg border border-gray-200 bg-white px-4 py-2">
      <Owlffer mood={offer ? 'celebration' : 'wink'} size={offer ? 64 : 40} />
      <p role="status" className="grow font-semibold text-[#861F41]">
        {offer ? 'You got the offer!' : 'Application saved.'}
      </p>
      <button type="button" aria-label="Dismiss confirmation" onClick={() => setDismissed(true)}
        className="grid size-11 shrink-0 place-items-center rounded-md text-gray-600 hover:bg-gray-100">
        <X aria-hidden="true" className="size-5" />
      </button>
    </div>
  );
}
