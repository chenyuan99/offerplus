import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { history } from './events';
import { type JobSelection } from '../services/resumeOpportunity';
import { loadSavedResumes } from '../services/resumeVersions';
import { analyzeResume } from '../../../supabase/functions/_shared/resume-match';
import { card, input, useRead } from './ui';
import { ExcerptPrompt } from './Context';

//= openspec/changes/connect-career-workflows/specs/career-workflows/spec.md#requirement-interview-preparation
//# Candidates SHALL review confirmed material or labeled alternatives and consent to specific interview excerpts.
export function InterviewPrep({ owner, selection }: Readonly<{ owner: string; selection: JobSelection }>) {
  const { job } = selection;
  const { value, error } = useRead(
    useCallback(async () => {
      if (!job.applicationId) throw new Error('Select an application.');
      const [events, data] = await Promise.all([history(owner, job.applicationId), loadSavedResumes(owner)]);
      return { events: events.filter((e) => e.kind === 'employer'), versions: data.versions };
    }, [owner, job.applicationId]),
  );
  const [alternate, setAlternate] = useState('');
  const [task, setTask] = useState('Technical follow-ups');
  const [manual, setManual] = useState('');
  const confirmed = value?.events.find((row) => row.version_id === job.confirmedId && row.description);
  const event = confirmed ?? value?.events[0];
  const snapshot = job.confirmedId === selection.version?.id ? selection.version : undefined;
  const base = snapshot?.resume_text ?? event?.resume_text ?? '';
  const resume = alternate ? (value?.versions.find((v) => v.id === alternate)?.resume_text ?? '') : base;
  const original = confirmed?.description ?? (!snapshot ? event?.description : '');
  const description = original || manual;
  const missing = analyzeResume(resume, description).missingKeywords;
  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4">
      <h1 className="text-xl font-semibold">
        Interview practice · {job.title} · {job.company}
      </h1>
      <Link className="underline" to="/interview/roadmap">
        General practice
      </Link>
      {!value ? (
        <p>{error || 'Loading interview materials…'}</p>
      ) : (
        <section className={card}>
          <label>
            <span>Practice resume</span>
            <select className={input} value={alternate} onChange={(e) => setAlternate(e.target.value)}>
              <option value="">
                {base ? 'Confirmed submission · ' + (snapshot?.name ?? event?.version_name) : 'No confirmed resume'}
              </option>
              {value.versions.map((v) => (
                <option key={v.id} value={v.id}>
                  Alternate draft · {v.name}
                </option>
              ))}
            </select>
          </label>
          <details>
            <summary>Review resume</summary>
            <p className="whitespace-pre-wrap">{resume || 'No resume selected'}</p>
          </details>
          {original ? (
            <details>
              <summary>Original role requirements</summary>
              <p className="whitespace-pre-wrap">{original}</p>
            </details>
          ) : (
            <>
              <label>
                <span>Original unavailable · Enter practice requirements</span>
                <textarea className={input} value={manual} onChange={(e) => setManual(e.target.value)} />
              </label>
              {job.description && (
                <button className="underline" onClick={() => setManual(job.description)}>
                  Use current saved description
                </button>
              )}
            </>
          )}
          <label>
            <span>Practice focus</span>
            <select className={input} value={task} onChange={(e) => setTask(e.target.value)}>
              <option>Technical follow-ups</option>
              <option>Behavioral questions</option>
              <option>Uncovered requirements</option>
            </select>
          </label>
          {task === 'Uncovered requirements' && (
            <p>Practice gaps · {missing.join(', ') || 'No uncovered terms identified'}</p>
          )}
          <ExcerptPrompt
            key={JSON.stringify([task, alternate, description])}
            task={'Ask interview questions for ' + task + '.'}
            role={job.title + ' at ' + job.company}
            resume={task === 'Uncovered requirements' ? '' : resume}
            description={task === 'Uncovered requirements' ? missing.join('\n') : description}
          />
        </section>
      )}
    </main>
  );
}
