import { useMemo, useState } from 'react';
import { compareResumeLines } from '../../../supabase/functions/_shared/resume-diff';
import { linkedVersion } from '../services/resumeOpportunity';
import type { ResumeVersion, SavedResumeData } from '../services/resumeVersions';

interface Props {
  data: SavedResumeData;
  draft: string;
  yaml?: string;
  applicationId?: number | null;
  confirmedId?: string | null;
  restore: (version: ResumeVersion) => void;
  disabled: boolean;
}

const button = 'rounded-md border border-gray-300 px-3 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-50';

function usage({ data, applicationId, confirmedId }: Props, id: string) {
  const links = new Set(data.links.filter(item => item.resume_version_id === id).map(item => item.application_id));
  return data.applications.flatMap(app => {
    const submitted = app.id === applicationId && confirmedId !== undefined
      ? confirmedId : linkedVersion(app.resume_confirmations ?? null);
    const label = [app.company_name, app.job_title, app.date_applied].join(' · ');
    const records = [];
    if (links.has(app.id)) records.push('Linked draft · ' + label);
    if (submitted === id) records.push('Confirmed submission · ' + label);
    return records;
  });
}

function VersionChoice({ props, label, value, select, allowDraft }: Readonly<{
  props: Props; label: string; value?: ResumeVersion; select: (id: string) => void; allowDraft?: boolean;
}>) {
  const records = value && usage(props, value.id);
  return (
    <div className="min-w-0 space-y-2">
      <label className="block font-medium">{label}
        <select className="mt-1 block w-full rounded-md border border-gray-300 p-2"
          value={value?.id ?? ''} onChange={event => select(event.target.value)}>
          {allowDraft && <option value="">Current draft</option>}
          {props.data.versions.map(item => (
            <option key={item.id} value={item.id}>
              {item.name} · {item.created_at.slice(0, 10)}{item.id === props.confirmedId && ' · Submitted'}
            </option>
          ))}
        </select>
      </label>
      {records && <p className="whitespace-pre-line wrap-anywhere text-gray-600">{records.join('\n') || 'No recorded application use'}</p>}
      {value && <button type="button" className={button} disabled={props.disabled}
        onClick={() => props.restore(value)}>Restore {value.name} as draft</button>}
    </div>
  );
}

function displayLine(line: string, mode: 'text' | 'source') {
  if (mode === 'text') return line;
  if (line === '') return <em>Blank line</em>;
  return <code className="whitespace-pre-wrap">{line.replace(/\r/g, '␍').replace(/\t/g, '⇥').replace(/ /g, '·')}</code>;
}

export function Differences({ before, after, mode = 'text' }: Readonly<{
  before: string; after: string; mode?: 'text' | 'source';
}>) {
  const changes = useMemo(() => compareResumeLines(before, after, mode).filter(row => row.change !== 'Unchanged'), [before, after, mode]);
  const [stacked, setStacked] = useState(false);
  const [limit, setLimit] = useState(50);
  if (!changes.length) return <p>No line changes.</p>;
  return <>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <strong>Changes ({changes.length})</strong>
      <button type="button" className={button} aria-pressed={stacked}
        onClick={() => setStacked(!stacked)}>Stack changes</button>
    </div>
    <ol className="divide-y divide-gray-200">
      {changes.slice(0, limit).map(row => (
        <li className="space-y-1 py-3" key={row.key}>
          <strong>{row.change}</strong>
          <div className={'grid gap-2 wrap-anywhere ' + (stacked ? '' : 'md:grid-cols-2')}>
            {row.before !== undefined && <p className="rounded-md bg-gray-50 p-2"><span className="block text-xs font-medium">Original</span>{displayLine(row.before, mode)}</p>}
            {row.after !== undefined && <p className={'rounded-md bg-green-50 p-2 text-green-900 ' + (stacked ? '' : 'md:col-start-2')}>
              <span className="block text-xs font-medium">Compared</span>{displayLine(row.after, mode)}</p>}
          </div>
        </li>
      ))}
    </ol>
    {changes.length > limit && <button type="button" className={button} onClick={() => setLimit(limit + 50)}>Show more changes</button>}
  </>;
}

//= openspec/changes/improve-resume-workflows/specs/resume-workflows/spec.md#requirement-version-review
//# ResumeGPT SHALL compare owned versions and drafts, distinguish submission and link usage and restore copies without updating saved records.
export function VersionReview(props: Readonly<Props>) {
  const [open, setOpen] = useState(false);
  const [left, setLeft] = useState<string>();
  const [right, setRight] = useState('');
  const versions = props.data.versions;
  const original = versions.find(item => item.id === (left ?? props.confirmedId)) ?? versions[0];
  const compared = versions.find(item => item.id === right);
  const otherSource = compared ? compared.rendercv_yaml : props.yaml;
  if (!original) return null;
  return (
    <div className="space-y-3 text-sm">
      <button type="button" className={button} aria-expanded={open} onClick={() => setOpen(!open)}>Compare versions</button>
      {open && <section aria-label="Version comparison" className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <VersionChoice props={props} label="Original version" value={original} select={setLeft} />
          <VersionChoice props={props} label="Compare with" value={compared} select={setRight} allowDraft />
        </div>
        <Differences before={original.resume_text} after={compared?.resume_text ?? props.draft} />
        {original.rendercv_yaml && otherSource && <details>
          <summary>Compare YAML source</summary>
          <p>Spaces appear as ·, tabs as ⇥ and carriage returns as ␍.</p>
          <Differences mode="source" before={original.rendercv_yaml} after={otherSource} />
        </details>}
      </section>}
    </div>
  );
}
