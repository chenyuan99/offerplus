import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { opportunityHref } from '../services/resumeOpportunity';
import { button, card, input, primary } from './ui';

interface Listing {
  id: string;
  url?: string;
  company_name: string;
  title: string;
}
export function TailorListing({ listing }: Readonly<{ listing: Listing }>) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-3">
      <button className={button} aria-expanded={open} onClick={() => setOpen(!open)}>
        Tailor resume
      </button>
      {open && <Review key={JSON.stringify(listing)} listing={listing} cancel={() => setOpen(false)} />}
    </div>
  );
}
//= openspec/changes/connect-career-workflows/specs/career-workflows/spec.md#requirement-discovery
//# Listings and the extension SHALL open an owned opportunity by ID with explicit review before description transfer.
function Review({ listing, cancel }: Readonly<{ listing: Listing; cancel: () => void }>) {
  const navigate = useNavigate();
  const [owner, setOwner] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    let active = true;
    async function load() {
      const { data } = await supabase.auth.getUser();
      if (!data.user) throw new Error('Sign in to save this listing.');
      const row = await supabase.from('jobgpt_jobposting').select('*').eq('id', listing.id).single();
      if (
        row.data?.title !== listing.title ||
        row.data.company_name !== listing.company_name ||
        row.data.url !== listing.url
      )
        throw new Error('Listing changed. Reload to review it.');
      if (active) {
        setText(String(row.data.description || row.data.job_description || '').slice(0, 20000));
        setOwner(data.user.id);
      }
    }
    void load().catch((cause) => {
      if (active) setError(cause.message);
    });
    return () => {
      active = false;
      mounted.current = false;
    };
  }, [listing]);
  async function save() {
    setBusy(true);
    try {
      const link = listing.url?.startsWith('https://')
        ? listing.url
        : 'https://www.offerplus.io/job-postings?listing=' + encodeURIComponent(listing.id);
      const result = await supabase.rpc('tailor_listing', {
        expected_owner: owner,
        link,
        company: listing.company_name,
        title: listing.title,
        reviewed: text,
      });
      if (result.error || !(result.data?.applicationId || result.data?.savedJobId)) throw new Error('Could not save this posting.');
      if (mounted.current) navigate(opportunityHref('resumegpt', result.data));
    } catch {
      setError('Check your session and reopen this listing.');
      setBusy(false);
    }
  }
  return (
    <div className={card}>
      <p>
        Reuse the matching opportunity or save this job without applying. Reviewed text replaces the saved description.
        Leave blank to keep it or paste later.
      </p>
      <label>
        <span>Review job description</span>
        <textarea
          className={input}
          rows={5}
          value={text}
          disabled={!owner || busy}
          maxLength={20000}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <button className={primary} disabled={!owner || busy} onClick={() => void save()}>
        Save and open ResumeGPT
      </button>
      <button className={button} disabled={busy} onClick={cancel}>
        Cancel
      </button>
    </div>
  );
}
