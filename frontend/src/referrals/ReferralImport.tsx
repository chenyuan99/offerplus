import { useCallback, useEffect, useRef, useState } from 'react';
import { FileUp } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { ImportSession } from './importSession';

type ImportProps = Readonly<{
  userId: string;
  onImported: () => void;
  onClose: () => void;
}>;

type PreviewRow = ReturnType<ImportSession['contact']> & { index: number };

export function ReferralImport(props: ImportProps) {
  // Remount before painting a different account's view.
  return <ImportCard key={props.userId} {...props} />;
}

//= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-local-preview
//# The importer SHALL preview selected Markdown locally without following embedded links and clear the preview on cancel or identity change.
function ImportCard({ userId, onImported, onClose }: ImportProps) {
  const [session] = useState(() => new ImportSession(supabase));
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'reading' | 'saving' | null>(null);
  const generation = useRef(0);

  const reset = useCallback(() => {
    generation.current++;
    session.cancel();
    setRows([]);
    setSelected([]);
    setError('');
    setBusy(null);
  }, [session]);

  useEffect(() => {
    session.changeAccount(userId);
    globalThis.addEventListener('pagehide', reset);
    return () => {
      generation.current++;
      session.changeAccount();
      globalThis.removeEventListener('pagehide', reset);
    };
  }, [session, reset, userId]);

  async function preview(file: File) {
    reset();
    if (file.size > 1024 * 1024) {
      setError('Choose a Markdown file of 1 MB or less.');
      return;
    }
    const current = generation.current;
    setBusy('reading');
    try {
      const markdown = await file.text();
      if (generation.current !== current) return;
      const count = session.preview(markdown);
      if (!count) setError('No contacts found. Check the headings and contact labels.');
      setRows(Array.from({ length: count }, (_, index) => ({ index, ...session.contact(index) })));
    } catch {
      if (generation.current === current) setError('Could not read this file. Try another Markdown file.');
    } finally {
      if (generation.current === current) setBusy(null);
    }
  }

  //= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-selective-save
  //# The importer SHALL persist only selected fields for the current owner and avoid duplicate rows on retry.
  async function save() {
    const current = generation.current;
    setBusy('saving');
    setError('');
    try {
      await session.confirm(selected);
    } catch {
      if (generation.current === current) {
        setBusy(null);
        setError('Could not confirm the import. Retry with the same selection to skip duplicates.');
      }
      return;
    }
    if (generation.current === current) {
      reset();
      onImported();
    }
  }

  return (
    <section aria-label="Import referral contacts" className="rounded-xl border border-gray-200 bg-white p-5 text-sm text-gray-700 shadow-sm">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-gray-900">
        <FileUp aria-hidden="true" className="h-5 w-5 text-[#861F41]" />
        Import from Markdown
      </h2>
      <p className="mt-1">Preview stays on this device. Only the contacts you select will be saved to your account.</p>
      <p className="mt-4 text-gray-600">
        Use a heading like <code># Example Robotics</code> for each company. Put <code>Email:</code> or <code>WeChat:</code> and its value on the next line. Chinese labels 邮箱 and 微信 also work.
      </p>
      <label className="mt-3 inline-flex cursor-pointer items-center rounded-md border border-gray-300 px-3 py-2 font-medium focus-within:ring-2 focus-within:ring-[#861F41]">
        {busy === 'reading' ? 'Reading…' : 'Choose Markdown file'}
        <input
          className="sr-only"
          type="file"
          accept=".md,.markdown,text/markdown"
          disabled={busy === 'saving' || !userId}
          onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void preview(file);
          }}
        />
      </label>
      {rows.length > 0 && (
        <fieldset className="mt-4 min-w-0" disabled={busy === 'saving'}>
          <legend className="mb-2 font-medium text-gray-900" aria-live="polite">
            {selected.length} of {rows.length} selected · Duplicates are skipped
          </legend>
          <div className="max-h-64 divide-y divide-gray-200 overflow-auto rounded-lg border border-gray-200">
            {rows.map(({ index, employer, channel, contact_value }) => (
              <label key={index} className="flex cursor-pointer items-center gap-3 p-3 has-checked:bg-gray-50">
                <input
                  className="h-4 w-4 shrink-0 accent-[#861F41]"
                  type="checkbox"
                  checked={selected.includes(index)}
                  onChange={event => {
                    const checked = event.currentTarget.checked;
                    setSelected(previous => checked ? [...previous, index] : previous.filter(id => id !== index));
                  }}
                />
                <span className="min-w-0 break-all">
                  <strong className="block font-medium text-gray-900">{employer}</strong>
                  {channel === 'email' ? 'Email' : 'WeChat'} · {contact_value}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {error && <p role="alert" className="mt-3 text-red-700">{error}</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" disabled={busy === 'saving'} onClick={() => { reset(); onClose(); }} className="rounded-md border border-gray-300 px-4 py-2 font-medium">
          Cancel
        </button>
        <button type="button" disabled={!!busy || !selected.length} onClick={save} className="rounded-md bg-[#861F41] px-4 py-2 font-medium text-white disabled:opacity-50">
          {busy === 'saving' ? 'Saving…' : 'Save selected'}
        </button>
      </div>
    </section>
  );
}
