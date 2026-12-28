import { useState } from 'react';
import { button, download } from '../career/ui';
import { renderYaml } from '../services/rendercv';

type Props = { owner: string; source: string; attach?: (file: File) => void };

export function RenderCvExport({ owner, source, attach }: Readonly<Props>) {
  const [pdf, setPdf] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function generate() {
    setBusy(true);
    setError('');
    try {
      setPdf(await renderYaml(source, owner));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not render this version. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 text-sm">
      <p>Selected RenderCV version · Generate its PDF on the OfferPlus server.</p>
      <div className="flex flex-wrap gap-2">
        <button
          className={button}
          onClick={() => download(new Blob([source], { type: 'application/yaml' }), 'resume.yaml')}
        >
          Download YAML
        </button>
        {pdf ? (
          <>
            <button className={button} onClick={() => download(pdf, pdf.name)}>
              Download RenderCV PDF
            </button>
            {attach && (
              <button className={button} onClick={() => attach(pdf)}>
                Use RenderCV PDF for history
              </button>
            )}
          </>
        ) : (
          <button className={button} disabled={busy} onClick={() => void generate()}>
            {busy ? 'Rendering…' : 'Generate RenderCV PDF'}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
