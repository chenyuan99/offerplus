import { useEffect, useState } from 'react';
import { MAX_RESUME_MATCH_TEXT_LENGTH } from '../../../supabase/functions/_shared/resume-match.ts';
import { importProfileResume, loadProfileResume, saveProfileResume } from '../services/profileResume';

export function ProfileResumeSettings({ userId }: Readonly<{ userId: string }>) {
  const [draft, setDraft] = useState('');
  const [saved, setSaved] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (window.location.hash === '#resume-settings') {
      document.getElementById('resume-settings')?.scrollIntoView?.({ block: 'start' });
    }
    let active = true;
    loadProfileResume(userId).then(text => {
      if (!active) return;
      setDraft(text);
      setSaved(text);
      setLoaded(true);
    }).catch(() => {
      if (active) setError('Could not load your profile resume. Reload this page to try again.');
    });
    return () => { active = false; };
  }, [userId]);

  async function importFile(file: File) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      setDraft(await importProfileResume(file));
      setMessage('Imported for review. Save to update your profile resume.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not import the file.');
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await saveProfileResume(userId, draft);
      setSaved(draft);
      setMessage('Profile resume saved.');
    } catch {
      setError('Could not save your profile resume. Your draft is unchanged.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="resume-settings" aria-label="ResumeGPT resume settings" className="mt-6 border-t border-gray-200 pt-6 space-y-3 scroll-mt-24">
      <h3 className="text-lg font-semibold text-gray-900">ResumeGPT resume settings</h3>
      <p className="text-sm text-gray-600">Your base resume is shared with ResumeGPT. Edit or import text here, then save. This does not change your uploaded document or job-specific versions.</p>
      <label className="block text-sm font-medium text-gray-700">
        <span>Import text, Markdown or DOCX</span>
        <input type="file" accept=".txt,.md,.markdown,.docx" disabled={!loaded || busy}
          className="block mt-2 w-full text-sm text-gray-600"
          onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void importFile(file);
          }} />
      </label>
      <label className="block text-sm font-medium text-gray-700">
        <span>Profile resume text</span>
        <textarea rows={10} value={draft} maxLength={MAX_RESUME_MATCH_TEXT_LENGTH}
          disabled={!loaded || busy} placeholder="Paste the text from your resume"
          className="mt-1 block w-full rounded-md border border-gray-300 p-3 text-sm"
          onChange={event => { setDraft(event.target.value); setMessage(''); }} />
      </label>
      <p className="text-xs text-gray-500">{draft.length.toLocaleString()} / 20,000 characters. DOCX files are parsed locally using Rust/WebAssembly. For PDF or legacy Word (.doc), paste the extracted text here.</p>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {message && <output className="block text-sm text-green-700">{message}</output>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={!loaded || busy || draft === saved || draft.length > MAX_RESUME_MATCH_TEXT_LENGTH}
          onClick={() => void save()}
          className="rounded-md bg-[#861F41] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          Save profile resume
        </button>
        <a href="/resumegpt" className="text-sm font-medium text-[#861F41] hover:underline">Open ResumeGPT</a>
      </div>
    </section>
  );
}
