import { useEffect, useState, type ReactNode } from 'react';
export const button =
  'rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50';
export const input = 'block mt-1 w-full min-w-0 rounded-md border border-gray-300 bg-white p-2 text-sm text-gray-900';
export const card = 'space-y-3 rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-800 wrap-anywhere';
export const primary = 'rounded-md bg-[#861F41] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
export function Panel({ title, children, triggerId }: Readonly<{ title: string; children: ReactNode; triggerId?: string }>) {
  const [open, setOpen] = useState(false);
  return (
    <section className={card}>
      <button
        type="button"
        className="flex w-full items-center justify-between gap-3 text-left font-semibold"
        id={triggerId}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {title}
        <span aria-hidden="true">{open ? '−' : '+'}</span>
      </button>
      {open && children}
    </section>
  );
}
export function useRead<T>(read: () => Promise<T>) {
  const [value, setValue] = useState<T>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    read()
      .then((result) => {
        if (active) setValue(result);
      })
      .catch(() => {
        if (active) setError('Could not load this information. Reopen to retry.');
      });
    return () => {
      active = false;
    };
  }, [read]);
  return { value, setValue, error };
}
export function download(blob: Blob, filename: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
