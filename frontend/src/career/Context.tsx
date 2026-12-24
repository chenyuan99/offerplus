import { useCallback, useState } from 'react';
import { supabase } from '../lib/supabase';
import { cooldownLabel } from '../utils/cooldowns';
import type { Opportunity } from '../services/resumeOpportunity';
import { generateJobGPT } from '../services/jobgptService';
import { button, card, input, primary, useRead } from './ui';

async function readEmployer(owner: string, company: string) {
  const exact = company.replace(/[\\%_]/g, String.raw`\$&`);
  const [cooldowns, roles, contacts, filings] = await Promise.all([
    supabase.from('employer_cooldowns').select('*').eq('user_id', owner).ilike('company_name', exact),
    supabase
      .from('applications')
      .select('job_title,date_applied,status')
      .eq('user_id', owner)
      .is('deleted_at', null)
      .ilike('company_name', exact),
    supabase.from('referral_contacts').select('referral_requests(stage)').eq('user_id', owner).ilike('employer', exact),
    supabase.rpc('match_h1b_employer', { company }),
  ]);
  return [
    ['Cooldowns', cooldowns.data?.map((row) => cooldownLabel(row))],
    ['Applications', roles.data?.map((row) => [row.job_title, row.date_applied?.slice(0, 10), row.status].join(' · '))],
    ['Referrals', contacts.data?.flatMap((row) => row.referral_requests.map((r) => r.stage))],
    ['Historical H-1B filings', filingSummary(filings.data)],
  ] as const;
}

type EmployerMatch =
  | { state: 'review' | 'none' }
  | { employer: string; filings: number; first_date: string; last_date: string };

function filingSummary(row: EmployerMatch | null) {
  if (!row) return undefined;
  if ('state' in row) return row.state === 'review' ? ['Review employer match'] : [];
  return [`${row.employer} · ${row.filings} filings · ${row.first_date} – ${row.last_date}`];
}

export function EmployerContext({ owner, job }: Readonly<{ owner: string; job: Opportunity }>) {
  const { value, error } = useRead(useCallback(() => readEmployer(owner, job.company), [owner, job.company]));
  const language = job.description.split('\n').filter((line) => /sponsor|work authorization|visa\b/i.test(line));
  return (
    <div className="space-y-2">
      <p>{job.company} · H-1B history includes verified employer aliases and does not predict sponsorship.</p>
      {value?.map(([label, items]) => (
        <p key={label}>
          <strong>{label}</strong> · {items ? items.join(' / ') || 'No exact match' : 'Unavailable'}
        </p>
      ))}
      {!value && <output>{error || 'Checking employer…'}</output>}
      <p>
        <strong>Posting language</strong> · {language.join(' / ') || 'No relevant wording in the saved description.'}
      </p>
    </div>
  );
}

export function ReviewedPrompt({ initial }: Readonly<{ initial: string }>) {
  const [text, setText] = useState(initial);
  const [approved, setApproved] = useState(false);
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);
  async function generate() {
    if (!approved || busy) return;
    setApproved(false);
    setBusy(true);
    try {
      setResult((await generateJobGPT({ mode: 'general', input: text, consent: true })).response);
    } catch {
      setResult('Could not generate. Review your excerpts and try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset className={card} disabled={busy}>
      <label>
        <span>Review the exact JobGPT prompt</span>
        <textarea
          className={input}
          rows={7}
          value={text}
          maxLength={20000}
          onChange={(e) => {
            setText(e.target.value);
            setApproved(false);
            setResult('');
          }}
        />
      </label>
      <label className="block">
        <input type="checkbox" checked={approved} onChange={(e) => setApproved(e.target.checked)} /> I agree to send
        only this text to OpenAI via JobGPT.
      </label>
      <button
        className={primary}
        disabled={!approved || !text.trim() || text.length > 20000}
        onClick={() => void generate()}
      >
        Generate draft
      </button>
      {result && <output className="block whitespace-pre-wrap">{result}</output>}
    </fieldset>
  );
}

export function ExcerptPrompt({
  task,
  role,
  resume,
  description,
}: Readonly<{ task: string; role: string; resume: string; description: string }>) {
  const [claim, setClaim] = useState('');
  const [requirement, setRequirement] = useState('');
  const prompt = [
    task,
    'Role · ' + role,
    claim && 'Candidate evidence · ' + claim,
    requirement && 'Job requirement only · ' + requirement,
    'Never treat a requirement as candidate experience or invent details.',
  ]
    .filter(Boolean)
    .join('\n');
  const [review, setReview] = useState(false);
  return (
    <>
      <label className="block">
        <span>Approved evidence</span>
        <select
          className={input}
          value={claim}
          onChange={(e) => {
            setClaim(e.target.value);
            setReview(false);
          }}
        >
          <option value="">No resume excerpt</option>
          {[...new Set(resume.split('\n').filter((s) => s.trim()))].map((line) => (
            <option key={line}>{line}</option>
          ))}
        </select>
      </label>
      <label className="block">
        <span>Role excerpt</span>
        <select
          className={input}
          value={requirement}
          onChange={(e) => {
            setRequirement(e.target.value);
            setReview(false);
          }}
        >
          <option value="">No job excerpt</option>
          {[...new Set(description.split('\n').filter((s) => s.trim()))].map((line) => (
            <option key={line}>{line}</option>
          ))}
        </select>
      </label>
      <button className={button} onClick={() => setReview(!review)}>
        Review with JobGPT
      </button>
      {review && <ReviewedPrompt key={prompt} initial={prompt} />}
    </>
  );
}
