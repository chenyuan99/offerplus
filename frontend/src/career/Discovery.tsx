import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { button, input, primary } from './ui';
import { recordUsage } from './usage';

export type Target = { applicationId: number } | { savedJobId: string };

function fieldText(fields: FormData, name: string) {
  const value = fields.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

function listingUrl(value: string) {
  const url = new URL(value.trim());
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || url.href.length > 2000) {
    throw new Error('Invalid listing link');
  }
  return url.href;
}

//= openspec/changes/connect-career-workflows/specs/career-workflows/spec.md#requirement-discovery
//# Listings and the extension SHALL open an owned opportunity by ID with explicit review before description transfer.
//= openspec/changes/promote-saved-jobs/specs/saved-jobs/spec.md#requirement-saved-jobs
//# Signed-in candidates SHALL reach Saved Jobs from both menus and old listings links, save an HTTPS role manually and open it by ID without applying.
export function SaveJob({ onSaved, cancel }: Readonly<{ onSaved: (target: Target) => void; cancel: () => void }>) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const company = fieldText(fields, 'company');
    const title = fieldText(fields, 'title');
    if (!company || !title) {
      setError('Enter a company and job title.');
      return;
    }
    let link;
    try {
      link = listingUrl(fieldText(fields, 'link'));
    } catch {
      setError('Use an HTTPS job link without credentials or a fragment.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error('Sign in again');
      // Leave the description unchanged on duplicate saves. Review it in ResumeGPT.
      const { data, error: failed } = await supabase.rpc('tailor_listing', {
        expected_owner: auth.user.id, link, company, title, reviewed: '',
      });
      if (failed || !(data?.savedJobId || data?.applicationId)) throw new Error('Save failed');
      if (data.savedJobId) void recordUsage('saved_jobs.save');
      onSaved(data);
    } catch {
      setError('Could not save this job. Check your session and try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="rounded-xl border border-gray-200 bg-gray-50 p-5">
      <fieldset disabled={busy} className="grid gap-4 text-sm font-medium sm:grid-cols-2">
        <label className="sm:col-span-2">
          <span>Job link</span>
          <input name="link" type="url" placeholder="https://…" className={input} maxLength={2000} required />
        </label>
        <label>
          <span>Company</span>
          <input name="company" className={input} maxLength={300} required />
        </label>
        <label>
          <span>Job title</span>
          <input name="title" className={input} maxLength={300} required />
        </label>
        <p className="sm:col-span-2 font-normal text-gray-600">Saving reuses matching links. You can add a description in ResumeGPT.</p>
        {error && <p className="sm:col-span-2 text-red-700" role="alert">{error}</p>}
        <div className="flex gap-3 sm:col-span-2">
          <button type="submit" className={primary}>{busy ? 'Saving…' : 'Save job'}</button>
          <button type="button" className={button} onClick={cancel}>Cancel</button>
        </div>
      </fieldset>
    </form>
  );
}
