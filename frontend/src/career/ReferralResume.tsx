import { useCallback, useState } from 'react';
import { supabase } from '../lib/supabase';
import { listOpportunities, loadOpportunity } from '../services/resumeOpportunity';
import { loadSavedResumes } from '../services/resumeVersions';
import { loadLibrary } from './store';
import { button, input, useRead } from './ui';
import { ExcerptPrompt } from './Context';

interface Props {
  owner: string;
  request: string;
  application: number | null;
  employer: string;
}
async function readReferral(owner: string, request: string) {
  const [options, data, library, link] = await Promise.all([
    listOpportunities(owner),
    loadSavedResumes(owner),
    loadLibrary(owner),
    supabase
      .from('referral_resumes')
      .select(
        'application_id,saved_job_id,version_id,shared_on,saved_jobs(job_title,company_name),resume_versions(name)',
      )
      .eq('user_id', owner)
      .eq('request_id', request)
      .maybeSingle(),
  ]);
  if (link.error) throw link.error;
  return { options, versions: data.versions, library: library.content, association: link.data };
}

//= openspec/changes/connect-career-workflows/specs/career-workflows/spec.md#requirement-referral-context
//# Candidates SHALL associate a referral with an owned opportunity and separately record a dated shared version.
export function ReferralResume({ owner, request, application, employer }: Readonly<Props>) {
  const read = useCallback(() => readReferral(owner, request), [owner, request]);
  const { value, error, setValue } = useRead(read);
  const [choice, setChoice] = useState<string>();
  const [id, setId] = useState<string>();
  const [task, setTask] = useState('Introduction');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  if (!value) return <p>{error || 'Reading referral…'}</p>;
  const { options, versions, association: link, library } = value;
  const saved = link?.saved_job_id;
  const app = link?.application_id ?? application;
  const initial = saved ? '/resumegpt?savedJobId=' + saved : appHref(app);
  const href = choice ?? initial;
  const selected = id ?? link?.version_id ?? '';
  const version = versions.find((v) => v.id === selected);
  const prior = Array.isArray(link?.saved_jobs) ? link.saved_jobs[0] : link?.saved_jobs;
  const shared = Array.isArray(link?.resume_versions) ? link.resume_versions[0] : link?.resume_versions;
  const label =
    options.find((option) => option.href === href)?.label ??
    (prior && href === initial ? prior.job_title + ' · ' + prior.company_name : '');
  async function persist(mark: boolean) {
    setBusy(true);
    try {
      const params = new URLSearchParams(href.split('?')[1]);
      const job = await loadOpportunity(owner, params);
      if (job.company.trim().toLowerCase() !== employer.trim().toLowerCase()) throw new Error('Employer mismatch');
      const write = await supabase
        .from('referral_resumes')
        .upsert(
          {
            request_id: request,
            user_id: owner,
            saved_job_id: params.get('savedJobId'),
            application_id: params.get('applicationId'),
            version_id: selected,
            shared_on: mark ? date : null,
          },
          { onConflict: 'request_id' },
        )
        .select('request_id')
        .single();
      if (write.error) throw write.error;
      setValue(await read());
      setMessage(mark ? 'Recorded as shared. No message sent.' : 'Selection saved.');
    } catch {
      setMessage('Check your account and choose a role at this contact’s employer.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset className="space-y-2" disabled={busy}>
      {link?.shared_on && (
        <p>
          Shared · {shared?.name} · {link.shared_on}
        </p>
      )}
      <label>
        <span>Referral opportunity</span>
        <select
          className={input}
          value={href}
          disabled={Boolean(link?.shared_on)}
          onChange={(e) => setChoice(e.target.value)}
        >
          <option value="">Choose a role</option>
          {prior && !options.some((item) => item.href === initial) && (
            <option value={initial}>{prior.job_title} · Original saved job</option>
          )}
          {options
            .filter((item) => item.label.toLowerCase().endsWith(' · ' + employer.trim().toLowerCase()))
            .map((item) => (
              <option value={item.href} key={item.href}>
                {item.label} · {item.detail}
              </option>
            ))}
        </select>
      </label>
      <label>
        <span>Referral resume</span>
        <select
          className={input}
          value={selected}
          disabled={Boolean(link?.shared_on)}
          onChange={(e) => setId(e.target.value)}
        >
          <option value="">Choose a version</option>
          {versions.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
      </label>
      {!link?.shared_on && (
        <>
          <button className={button} disabled={!label || !version} onClick={() => void persist(false)}>
            Save association
          </button>
          <label>
            <span>Date shared</span>
            <input className={input} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <button className={button} disabled={!label || !version || !date} onClick={() => void persist(true)}>
            Mark resume already shared
          </button>
        </>
      )}
      <output>{message}</output>
      {label && (
        <>
          <label>
            <span>Message type</span>
            <select className={input} value={task} onChange={(e) => setTask(e.target.value)}>
              <option>Introduction</option>
              <option>Referral request</option>
              <option>Follow-up</option>
            </select>
          </label>
          <ExcerptPrompt
            key={JSON.stringify([task, href, selected])}
            role={label}
            task={'Draft a concise ' + task + ' without contact details.'}
            description=""
            resume={[...library.entries.map((e) => e.wording), version?.resume_text ?? ''].join('\n')}
          />
        </>
      )}
    </fieldset>
  );
}
function appHref(id: number | null) {
  return id ? '/resumegpt?applicationId=' + id : '';
}
