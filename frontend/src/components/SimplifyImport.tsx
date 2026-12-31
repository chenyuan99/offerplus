import { useRef, useState } from 'react';
import { MAX_IMPORT_BYTES, parseSimplifyCsv, type ImportPreview } from '../utils/simplifyImport';
import { importSimplifyApplications, previewOwner } from '../services/simplifyImport';

//= openspec/changes/import-from-simplify/specs/application-import/spec.md#requirement-confirm-import-from-dashboard
//# The dashboard SHALL support preview, cancellation, guarded confirmation, counts and refresh on success, and retry with visible errors on failure.
export function SimplifyImport({ onImported }: Readonly<{ onImported: () => void }>) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<(ImportPreview & { owner: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState('');

  async function read(file?: File) {
    if (!file || lock.current) return;
    lock.current = true;
    setBusy(true);
    setPreview(null);
    setError('');
    setResult('');
    try {
      if (file.size > MAX_IMPORT_BYTES) throw new Error('CSV must be 2 MiB or smaller');
      const owner = await previewOwner();
      setPreview({ ...parseSimplifyCsv(await file.text()), owner });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read CSV');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function confirm() {
    if (lock.current || !preview?.records.length || preview.errors.length) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const { inserted, skipped } = await importSimplifyApplications(preview.records, preview.owner);
      setResult(`${inserted} imported, ${skipped} skipped.`);
      setPreview(null);
      onImported();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function close() {
    setOpen(false);
    setPreview(null);
    setError('');
    setResult('');
  }
  return (
    <section className="contents">
      <button
        className="min-h-11 rounded-lg border border-gray-300 bg-white px-3 font-medium text-gray-900 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#861F41]"
        aria-expanded={open}
        disabled={busy}
        onClick={() => (open ? close() : setOpen(true))}
      >
        Import from Simplify
      </button>
      {open && (
        <div className="w-full min-w-0 space-y-3 rounded-lg border border-gray-200 bg-white p-4 text-sm text-gray-900">
          <h2 className="font-semibold">Import Simplify CSV</h2>
          <p>
            Choose your application CSV (up to 2 MiB / 2,000 rows). Review it before importing. Existing
            applications are preserved.
          </p>
          <label className="block font-medium">
            Simplify CSV file{' '}
            <input
              type="file"
              className="block mt-2 max-w-full file:mr-3 file:rounded-md file:border file:px-3 file:py-2"
              accept=".csv,text/csv"
              disabled={busy}
              onChange={(e) => {
                void read(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
          {error && (
            <p role="alert" className="text-red-700">
              {error}
            </p>
          )}
          {preview && (
            <>
              <p>Valid applications: {preview.records.length}. Duplicates will be skipped on import.</p>
              {preview.errors.length > 0 && (
                <div role="alert">
                  <p>Fix these errors and choose the file again:</p>
                  <ul className="max-h-40 list-disc overflow-auto break-words pl-5">
                    {preview.errors.map((message) => (
                      <li key={message}>{message}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="max-h-72 overflow-auto">
                <table className="w-full text-left text-sm">
                  <caption>Preview (first 10 records)</caption>
                  <thead>
                    <tr>
                      <th>Company</th>
                      <th>Job title</th>
                      <th>Status</th>
                      <th>Applied</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.records.slice(0, 10).map((app, i) => (
                      <tr
                        key={JSON.stringify([app.job_title, app.company_name, i])}
                        className="border-t border-gray-200 [&>td]:py-2 [&>td]:pr-3"
                      >
                        <td>{app.company_name}</td>
                        <td>{app.job_title}</td>
                        <td>{app.status}</td>
                        <td>{app.date_applied.slice(0, 10)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button
                className="rounded-md bg-[#861F41] px-4 py-2 text-white disabled:opacity-50"
                disabled={busy || !preview.records.length || !!preview.errors.length}
                onClick={() => void confirm()}
              >
                {busy ? 'Importing…' : 'Import applications'}
              </button>
            </>
          )}
          {result && <output className="block">{result}</output>}
          <button
            className="ml-2 rounded-md border px-4 py-2 disabled:opacity-50"
            disabled={busy}
            onClick={close}
          >
            Cancel / close
          </button>
        </div>
      )}
    </section>
  );
}
