import { useEffect, useMemo, useRef, useState } from 'react';
import { button, input, primary } from '../career/ui';
import { editField, inspectYaml, readYaml, renderYaml } from '../services/rendercv';

type Props = {
  owner: string;
  source?: string;
  text: string;
  change: (text: string, id: null, yaml?: string) => void;
};

const fieldClass = input + ' focus-visible:outline-[#861F41]';
function message(error: unknown) {
  return error instanceof Error && !(error instanceof RangeError)
    ? error.message
    : 'Simplify the YAML and try again.';
}

function inspect(source?: string) {
  if (source === undefined) return {};
  try {
    return { preview: inspectYaml(source) };
  } catch (error) {
    return { issue: message(error) };
  }
}

export function RenderCvEditor({ owner, source, text, change }: Readonly<Props>) {
  const [pending, setPending] = useState<string>();
  const [error, setError] = useState('');
  const [editingSource, setEditingSource] = useState(false);
  const [busy, setBusy] = useState(false);
  const yaml = pending ?? source;
  const { preview, issue } = useMemo(() => inspect(yaml), [yaml]);
  const request = useRef(0);
  useEffect(
    () => () => {
      request.current++;
    },
    [],
  );

  async function run(action: () => Promise<() => void>) {
    const id = ++request.current;
    setBusy(true);
    setError('');
    try {
      const commit = await action();
      if (id === request.current) commit();
    } catch (cause) {
      if (id === request.current) setError(message(cause));
    } finally {
      if (id === request.current) setBusy(false);
    }
  }

  function validate() {
    if (yaml === undefined || !preview) return;
    void run(async () => {
      await renderYaml(yaml, owner);
      return () => {
        change(preview.text, null, yaml);
        setPending(undefined);
      };
    });
  }

  function edit(value: string) {
    setError('');
    if (pending !== undefined) setPending(value);
    else change('', null, value);
  }

  return (
    <div className="space-y-3 text-sm text-gray-800" id="rendercv-editor" tabIndex={-1}>
      <label className="inline-block cursor-pointer rounded py-1 font-medium text-[#861F41] hover:underline focus-within:ring-2 focus-within:ring-[#861F41]">
        <span>Import RenderCV YAML</span>
        <input
          type="file"
          className="sr-only"
          disabled={busy}
          accept=".yaml,.yml"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file)
              void run(async () => {
                const raw = await readYaml(file);
                return () => setPending(raw);
              });
          }}
        />
      </label>
      {yaml !== undefined && (
        <fieldset disabled={busy} className="min-w-0 space-y-3">
          <legend className="font-semibold">
            {pending === undefined ? 'RenderCV résumé' : 'Review your import'}
          </legend>
          {preview && (
            <details open>
              <summary className="cursor-pointer py-2 font-medium">Résumé fields</summary>
              <div className="max-h-72 space-y-2 overflow-auto p-1">
                {preview.fields.map((field, index) => (
                  <label key={field.label + index} className="block wrap-anywhere">
                    {field.label.charAt(0).toUpperCase() + field.label.slice(1).replace(/_/g, ' ')}
                    <input
                      className={fieldClass}
                      spellCheck={false}
                      autoComplete="off"
                      value={field.value}
                      onChange={(e) => edit(editField(yaml, field, e.target.value))}
                    />
                  </label>
                ))}
              </div>
            </details>
          )}
          <details open={editingSource || !!issue} onToggle={(e) => setEditingSource(e.currentTarget.open)}>
            <summary className="cursor-pointer font-medium">YAML source · all fields and styling</summary>
            <textarea
              className={fieldClass + ' font-mono'}
              rows={12}
              spellCheck={false}
              aria-label="RenderCV YAML source"
              value={yaml}
              onChange={(e) => edit(e.target.value)}
            />
          </details>
          {issue && (
            <p className="text-red-700" role="alert">
              {issue}
            </p>
          )}
          {preview && (
            <details>
              <summary className="cursor-pointer font-medium">Matching text preview</summary>
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap wrap-anywhere bg-gray-50 p-3 font-sans">
                {preview.text}
              </pre>
            </details>
          )}
          {preview?.hasOutputSettings && (
            <p>Saved YAML keeps your output settings. OfferPlus ignores local paths and output switches when generating PDFs.</p>
          )}
          {pending !== undefined || !text ? (
            <>
              <p>
                Validation sends this file to the OfferPlus renderer. Validate changes before saving or matching.
              </p>
              <button className={primary} type="button" disabled={!preview || busy} onClick={validate}>
                {pending === undefined ? 'Validate changes' : 'Validate and replace draft'}
              </button>
            </>
          ) : (
            <output className="block text-green-700">Ready to match and save</output>
          )}
          {pending !== undefined ? (
            <button
              type="button"
              className={button}
              onClick={() => {
                setPending(undefined);
                setError('');
              }}
            >
              Cancel YAML import
            </button>
          ) : (
            <button
              type="button"
              className={button}
              onClick={() => {
                if (window.confirm('Switch to plain text? Unsaved YAML edits will be lost.')) change(text, null);
              }}
            >
              Switch to plain text
            </button>
          )}
        </fieldset>
      )}
      {busy && <output className="block">Checking your file…</output>}
      {error && (
        <p className="text-red-700" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
