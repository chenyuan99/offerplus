import { confirmFile, confirmedFile } from './confirmedFile';
import { useCallback, useState, useEffect } from 'react';
import type { ResumeVersion } from '../services/resumeVersions';
import type { Opportunity } from '../services/resumeOpportunity';
import { Differences } from '../components/VersionReview';
import { supabase } from '../lib/supabase';
import { amend, history, record, summarize, type HistoryRow } from './events';
import { button, input, primary, card, useRead } from './ui';
import { OriginalDownload } from './OriginalDownload';
import { Export } from './Export';

type Task = () => Promise<void | 'conflict' | 'unchanged' | 'confirmed'>;
type Run = (fn: Task) => void;
interface Props {
  owner: string;
  job: Opportunity;
  version?: ResumeVersion;
  draft: string;
  onFileConfirmed?: (version: string) => void;
  confirmedId?: string | null;
  inspection?: {event:string};
}
function Recorder({ job, version, owner, run }: Readonly<Props & { version: ResumeVersion; run: Run }>) {
  const [conflict, setConflict] = useState(false);
  const [file, setFile] = useState<File>();
  const [fields, setFields] = useState(() => ({
    action_id: crypto.randomUUID(),
    kind: 'employer',
    occurred_on: new Date().toISOString().slice(0, 10),
    method: '',
    requisition: '',
  }));
  const incomplete = !fields.occurred_on || !fields.method.trim();
  function save(request: typeof fields) {
    run(async () => {
      // Keep the new action for retries even if the separate event's response is lost.
      setFields(request);
      setConflict(false);
      if ((await record(owner, job, version, request, file)) === 'conflict') {
        setConflict(true);
        return 'conflict';
      }
      setFields({ ...request, action_id: crypto.randomUUID(), method: '' });
      setFile(undefined);
    });
  }
  return (
    <div className={card}>
      <ExportChoice owner={owner} version={version} attach={setFile} />
      <p>
        Record only material already shared. This stores the selected version and current job description privately.
        Nothing is sent.
      </p>
      <label>
        <span>Stage</span>
        <select className={input} value={fields.kind} onChange={(e) => setFields({ ...fields, kind: e.target.value })}>
          <option value="employer">Employer submission</option>
          <option value="recruiter">Recruiter review</option>
        </select>
      </label>
      <label>
        <span>Shared on</span>
        <input
          className={input}
          type="date"
          value={fields.occurred_on}
          onChange={(e) => setFields({ ...fields, occurred_on: e.target.value })}
        />
      </label>
      <label>
        <span>Method</span>
        <input
          className={input}
          placeholder="Portal or email"
          value={fields.method}
          maxLength={200}
          onChange={(e) => setFields({ ...fields, method: e.target.value })}
        />
      </label>
      <label>
        <span>Requisition (optional)</span>
        <input
          className={input}
          value={fields.requisition}
          onChange={(e) => setFields({ ...fields, requisition: e.target.value })}
        />
      </label>
      <label>
        <span>Final external file (optional)</span>
        <input
          className={input}
          type="file"
          accept=".pdf,.docx"
          onChange={(e) => {
            setFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </label>
      {file ? (
        <p>
          Original · {file.name}{' '}
          <button className={button} onClick={() => setFile(undefined)}>
            Remove attachment
          </button>
        </p>
      ) : (
        <p>Text only</p>
      )}
      <button className={primary} disabled={incomplete} onClick={() => save(fields)}>
        Record past event · {version.name}
      </button>
      {conflict && (
        <div role="alert" className="space-y-2">
          <p>
            This event was already saved with different details or a different file. Your changes are still here.
            Review the original below. To retry, restore the original selections. Only record a separate event
            if you shared the material again.
          </p>
          <button
            className={button}
            disabled={incomplete}
            onClick={() => save({ ...fields, action_id: crypto.randomUUID() })}
          >
            Record as a separate event
          </button>
        </div>
      )}
    </div>
  );
}

function ExportChoice({ owner, version, attach }: Readonly<{ owner: string; version: ResumeVersion; attach: (f: File) => void }>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={button} aria-expanded={open} onClick={() => setOpen(!open)}>
        Preview and export
      </button>
      {open && <Export owner={owner} version={version} attach={attach} />}
    </>
  );
}
function EventActions({ row, owner, run }: Readonly<{ row: HistoryRow; owner: string; run: Run }>) {
  const [note, setNote] = useState('');
  const [date, setDate] = useState(row.occurred_on ?? '');
  const [method, setMethod] = useState(row.method);
  const [outcome, setOutcome] = useState(row.outcome ?? '');
  const [email, setEmail] = useState(row.outcome_source === 'Email confirmed');
  const [referred, setReferred] = useState(Boolean(row.referred));
  return (
    <>
      {row.kind === 'employer' && (
        <details>
          <summary>Confirm outcome</summary>
          <select
            aria-label="Confirmed outcome"
            className={input}
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
          >
            <option value="">No outcome</option>
            {['Interview', 'Offer', 'Accepted', 'Rejected', 'Withdrawn'].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <label className="block">
            <input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} /> I verified this email
            update
          </label>
          <label className="block">
            <input type="checkbox" checked={referred} onChange={(e) => setReferred(e.target.checked)} /> Referred for
            this role
          </label>
          <button
            className={button}
            onClick={() =>
              run(() =>
                amend(owner, row.id, {
                  outcome: outcome || null,
                  referred,
                  outcome_source: email ? 'Email confirmed' : 'Manual',
                }),
              )
            }
          >
            Confirm for this submission
          </button>
        </details>
      )}
      <details>
        <summary>Correct or remove</summary>
        <label>
          <span>Correct date</span>
          <input className={input} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label>
          <span>Correct method</span>
          <input className={input} value={method} onChange={(e) => setMethod(e.target.value)} />
        </label>
        <label>
          <span>Correction note</span>
          <input className={input} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <button
          className={button}
          disabled={!note.trim() || !date || !method.trim()}
          onClick={() => run(() => amend(owner, row.id, { occurred_on: date, method, correction: note }))}
        >
          Save correction
        </button>
        <button
          className={button}
          onClick={() => {
            if (window.confirm('Remove this event, its outcome and original file permanently?'))
              run(() => amend(owner, row.id));
          }}
        >
          Remove event
        </button>
      </details>
    </>
  );
}

function EventCard({ row, owner, run, draft, recording, confirmed, choose }: Readonly<{
  row: HistoryRow; owner: string; run: Run; draft: string; recording?: Props;
  confirmed:boolean; choose:(id:string)=>void;
}>) {
  const [compare, setCompare] = useState(false);
  return (
    <article tabIndex={-1} id={'event-'+row.id} className={card + (confirmed ? ' ring-2 ring-[#861F41]' : '')}>
      {confirmed && <p className="font-semibold text-[#861F41]">Confirmed sent file · {row.file_name} · {row.occurred_on}</p>}
      <strong>
        {row.occurred_on ?? 'Date unknown'} · {row.kind} · {row.method}
      </strong>
      <p>
        {row.employer} · {row.role} {row.requisition} · {row.version_name}
      </p>
      {row.correction && <p>Correction · {row.correction}</p>}
      {row.outcome && (
        <p>
          {row.outcome} · {row.outcome_source}
        </p>
      )}
      {row.file_name ? (
        <>
          <OriginalDownload key={row.id} owner={owner} row={row} />
          <p>Event {row.id.slice(0, 8)} · SHA-256 · {row.checksum}</p>
          {!confirmed && recording?.onFileConfirmed && recording.job.applicationId === row.application_id &&
            row.kind === 'employer' && row.version_id && row.checksum && row.occurred_on && (
            <button className={button} onClick={() => run(async () => {
              if (!await confirmFile(owner, row.application_id, row)) return 'unchanged';
              choose(row.id);
              recording.onFileConfirmed?.(row.version_id!);
              return 'confirmed';
            })}>Confirm I submitted this file · {row.file_name}</button>
          )}
        </>
      ) : (
        <p>Text only · No file on record</p>
      )}
      <details>
        <summary>Frozen resume and description</summary>
        <p className="whitespace-pre-wrap">{row.resume_text}</p>
        <hr />
        <p className="whitespace-pre-wrap">{row.description || 'Description unavailable'}</p>
      </details>
      {draft && (
        <button className={button} onClick={() => setCompare(!compare)}>
          Compare with draft
        </button>
      )}
      {compare && <Differences before={row.resume_text} after={draft} />}
      <EventActions row={row} owner={owner} run={run} />
    </article>
  );
}

export function Timeline({
  owner,
  application,
  draft,
  linkedId,
  onRetry,
  recording,
}: Readonly<{ owner: string; application: number; draft?: string; linkedId?: string; onRetry?: () => void; recording?: Props }>) {
  const linked = useRead(useCallback(async () => {
    if (!linkedId) return '';
    const { data, error } = await supabase.from('resume_versions').select('user_id,id,resume_text')
      .eq('user_id', owner).eq('id', linkedId).single();
    if (error || data?.user_id !== owner || data.id !== linkedId) throw new Error('Draft unavailable');
    return data.resume_text as string;
  }, [owner, linkedId]));
  const read = useCallback(() => history(owner, application), [owner, application]);
  const { value, setValue, error } = useRead(read);
  const inspection = recording?.inspection;
  const confirmedId = recording?.confirmedId;
  const receipt = useRead(useCallback(async () => {
    if (!confirmedId) return null;
    const file = await confirmedFile(owner,application);
    return file?.versionId === confirmedId ? file.id : null;
  }, [owner, application, confirmedId]));
  useEffect(()=>{
    if(!inspection || !value) return;
    const target=document.getElementById('event-'+inspection.event);
    target?.focus();
    target?.scrollIntoView({block:'center'});
  }, [inspection,value]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function perform(task: Task) {
    if (busy) return;
    setMessage('');
    setBusy(true);
    try {
      const result = await task();
      if (result === 'unchanged') return;
      if (result === 'confirmed') {
        setMessage('Submitted file verified and confirmed.');
        return;
      }
      if (result !== 'conflict') setMessage('History updated.');
      setValue(await read());
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Refresh to verify this change.');
    } finally {
      setBusy(false);
    }
  }
  const run: Run = (task) => { void perform(task); };
  if (error && onRetry) return (
    <div role="alert">Unable to load submission activity. <button type="button" className={button} onClick={onRetry}>Retry activity</button></div>
  );
  if (!value) return <p>{error || 'Reading submission history…'}</p>;
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-3">
      {recording?.version && (
        <Recorder key={recording.version.id} {...recording} version={recording.version} run={run} />
      )}
      <output>{message}</output>
      {confirmedId && receipt.value === null && <p>Version only · no confirmed file. Choose the exact original below.</p>}
      {receipt.error && <p role="alert">Could not verify the confirmed sent file. Reopen history to retry.</p>}
      {linked.error && <p>Linked draft unavailable for comparison.</p>}
      {!value.length && <p>No recorded submissions.</p>}
      {value.map((row) => (
        <EventCard confirmed={receipt.value === row.id && row.version_id===confirmedId} choose={receipt.setValue} recording={recording} key={row.id} row={row} draft={draft ?? linked.value ?? ''} owner={owner} run={run} />
      ))}
    </fieldset>
  );
}

export function Outcomes({ owner }: Readonly<{ owner: string }>) {
  const { value, error } = useRead(
    useCallback(async () => {
      const result = await supabase
        .from('resume_events')
        .select('application_id,version_id,version_name,role_profile,outcome,referred')
        .eq('user_id', owner)
        .eq('kind', 'employer')
        .not('outcome', 'is', null);
      if (result.error) throw result.error;
      return summarize(result.data);
    }, [owner]),
  );
  return (
    <div className="space-y-2">
      <p>
        Confirmed submission events only. Multiple submissions can count separately. These counts cannot establish
        cause.
      </p>
      {!value?.length && <p>{error || 'No confirmed outcomes yet.'}</p>}
      {value?.map((group) => (
        <p key={group.label}>
          <strong>
            {group.label} (n={group.n})
          </strong>{' '}
          · {group.counts.map(([key, n]) => key + ' ' + n).join(' · ')}
        </p>
      ))}
    </div>
  );
}
