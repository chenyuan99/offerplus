import { useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { importProfileResume } from '../services/profileResume';

//= openspec/changes/improve-resume-workflows/specs/resume-workflows/spec.md#requirement-local-import
//# ResumeGPT SHALL preview a local document and replace the draft only after approval.
export function ResumeImport({ onReplace }: Readonly<{ onReplace: (text: string) => void }>) {
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const request = useRef(0);
  useEffect(() => () => { request.current++; }, []);

  function cancel() {
    request.current++;
    setLoading(false);
    setPreview('');
    setError('');
  }

  async function read(file: File) {
    cancel();
    const current = request.current;
    setLoading(true);
    try {
      const text = await importProfileResume(file);
      if (!text.trim()) throw new Error('The file contains no resume text.');
      if (current === request.current) setPreview(text);
    } catch (cause) {
      if (current === request.current) setError(cause instanceof Error ? cause.message : 'Could not read this file.');
    } finally {
      if (current === request.current) setLoading(false);
    }
  }

  return (
    <div className="text-sm">
      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded py-1 font-medium text-[#861F41] hover:underline focus-within:ring-2">
        <Upload aria-hidden="true" className="size-4" /> Import resume
        <input className="sr-only" type="file" accept=".docx,.txt,.md,.markdown" onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void read(file);
        }} />
      </label>
      <span className="ml-2 text-xs text-gray-500">DOCX, TXT or Markdown</span>
      {error && <p role="alert" className="text-red-700 wrap-anywhere">{error}</p>}
      {(loading || preview) && (
        <section aria-label="Import preview" className="mt-2 space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
          {loading ? <output>Reading on this device…</output> : <>
            <p className="font-medium">Review before replacing the draft</p>
            <div className="max-h-52 overflow-auto whitespace-pre-wrap wrap-anywhere">{preview}</div>
            <p className="text-xs text-gray-600">Your profile and saved versions stay unchanged.</p>
          </>}
          <div className="flex flex-wrap gap-3">
            {preview && <button type="button" className="rounded-md bg-[#861F41] px-3 py-2 text-white"
              onClick={() => { onReplace(preview); cancel(); }}>Replace draft</button>}
            <button type="button" className="px-2 py-2 font-medium hover:underline" onClick={cancel}>Cancel import</button>
          </div>
        </section>
      )}
    </div>
  );
}
