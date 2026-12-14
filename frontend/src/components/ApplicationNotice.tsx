import { useEffect, useState } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { X } from 'lucide-react';
import { Owlffer, type OwlfferMood } from './Owlffer';

const messages = new Map<string, { mood: OwlfferMood; size: number; text: string }>([
  ['saved', { mood: 'wink', size: 40, text: 'Application saved.' }],
  ['interview', { mood: 'discovery', size: 48, text: 'Interview added.' }],
  ['offer', { mood: 'celebration', size: 64, text: 'You got the offer!' }],
  ['accepted', { mood: 'accepted', size: 64, text: 'Offer accepted. Congratulations!' }],
  ['rejected', { mood: 'encouragement', size: 40, text: 'Marked as rejected. On to the next opportunity.' }],
]);

//= openspec/changes/integrate-owlffer-web/specs/website-mascot/spec.md#requirement-save-feedback
//# The tracker SHALL acknowledge a successful new application with a wink and show a dismissible celebration only on a confirmed edit into offer status.
//= openspec/changes/integrate-owlffer-milestones/specs/transition-feedback/spec.md#requirement-web-transitions
//# The web tracker SHALL show discovery, acceptance or encouragement once for a confirmed status change to interview, accepted or rejected respectively.
export function ApplicationNotice() {
  const { state } = useLocation();
  // Reload and back/forward restore location state but aren't fresh saves.
  const notice = useNavigationType() === 'PUSH' ? state?.notice : null;
  const message = messages.get(notice);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!message || notice === 'offer') return;
    const timer = window.setTimeout(() => setDismissed(true), 4000);
    return () => window.clearTimeout(timer);
  }, [message, notice]);

  if (dismissed || !message) return null;
  return (
    <div className="mb-5 flex items-center gap-3 rounded-lg border border-gray-200 bg-white px-4 py-2">
      <Owlffer mood={message.mood} size={message.size} />
      <output className="grow font-semibold text-[#861F41]">
        {message.text}
      </output>
      <button type="button" aria-label="Dismiss confirmation" onClick={() => setDismissed(true)}
        className="grid size-11 shrink-0 place-items-center rounded-md text-gray-600 hover:bg-gray-100">
        <X aria-hidden="true" className="size-5" />
      </button>
    </div>
  );
}
