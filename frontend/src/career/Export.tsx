import { RenderCvExport } from '../components/RenderCvExport';
import { recordUsage } from './usage';
import { useEffect, useState } from 'react';
import type { ResumeVersion } from '../services/resumeVersions';
import { input, button, card, download } from './ui';
import type { renderDocuments } from './documents';

type Output = Awaited<ReturnType<typeof renderDocuments>>;
type Props = { version: ResumeVersion; owner: string; attach?: (file: File) => void };
export function Export(props: Readonly<Props>) {
  const source = props.version.rendercv_yaml;
  if (!source) return <TextExport {...props} />;
  return <div className="space-y-4">
    <RenderCvExport key={props.version.id} source={source} owner={props.owner} attach={props.attach} />
    <LegacyLayout {...props} />
  </div>;
}

function LegacyLayout(props: Readonly<Props>) {
  const [open, setOpen] = useState(false);
  return <details onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>Plain text layout · PDF and DOCX</summary>
    {open && <TextExport {...props} />}
  </details>;
}

function TextExport({ version, attach }: Readonly<Props>) {
  const [sections, setSections] = useState(() =>
    version.resume_text.split(/\r?\n\s*\r?\n/).map((text, id) => ({ text, id })),
  );
  const [target, setTarget] = useState(1);
  const [result, setResult] = useState<Output>();
  const [error, setError] = useState('');
  const source = sections.map((section) => section.text).join('\n\n');
  useEffect(() => {
    let active = true;
    void import('./documents')
      .then((api) => api.renderDocuments(source))
      .then((output) => {
        if (active) setResult(output);
      })
      .catch((cause) => {
        if (active)
          setError(
            'Could not verify this export. ' + (cause instanceof Error ? cause.message : 'Try another version.'),
          );
      });
    return () => {
      active = false;
    };
  }, [source]);
  function up(index: number) {
    setResult(undefined);
    setError('');
    const next = [...sections];
    next.splice(index - 1, 0, ...next.splice(index, 1));
    setSections(next);
  }
  const overflow = result && result.pages.length > target;
  return (
    <div className="space-y-3">
      <p>
        Frozen version · {version.name}. Blank lines separate sections. Word pagination may vary with installed fonts.
      </p>
      <label>
        <span>Page target</span>
        <select className={input} value={target} onChange={(e) => setTarget(Number(e.target.value))}>
          <option value={1}>One page</option>
          <option value={2}>Two pages</option>
        </select>
      </label>
      {sections.length > 1 && (
        <details>
          <summary>Section order</summary>
          {sections.map((section, i) => (
            <div key={section.id}>
              <button disabled={!i} className={button} onClick={() => up(i)}>
                Move up
              </button>{' '}
              {section.text.slice(0, 60)}
            </div>
          ))}
        </details>
      )}
      {error && <p role="alert">{error}</p>}
      {!result && !error && <output>Rendering and extracting both files locally…</output>}
      {result && (
        <>
          <div className="max-h-96 space-y-3 overflow-auto bg-gray-50 p-2">
            {result.pages.map((lines, i) => (
              <article key={'page-' + (i + 1)} className={card}>
                <strong>
                  Page {i + 1} of {result.pages.length}
                </strong>
                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed">{lines.join('\n')}</pre>
              </article>
            ))}
          </div>
          {overflow && <p role="alert">Page target exceeded. Shorten a copy or change the target.</p>}
          {result.problems.map((problem) => (
            <p key={problem} role="alert">
              {problem}
            </p>
          ))}
          {!overflow && !result.problems.length && (
            <>
              <output>PDF and DOCX text verified</output>
              {[result.pdf, result.docx].map((file) => (
                <div key={file.name} className="flex flex-wrap gap-2">
                  <button className={button} onClick={() => {
                    download(file, file.name);
                    void recordUsage('resumegpt.export');
                  }}>
                    Download {file.name}
                  </button>
                  {attach && (
                    <button className={button} onClick={() => attach(file)}>
                      Use {file.name} for history
                    </button>
                  )}
                </div>
              ))}
            </>
          )}
        </>
      )}
    </div>
  );
}
