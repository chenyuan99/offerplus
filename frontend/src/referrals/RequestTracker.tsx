import { ReferralResume } from '../career/ReferralResume';
import { Panel } from '../career/ui';
import { useEffect, useState } from 'react';
import { today as localDay } from '../utils/applicationTracker';
import { Copy } from 'lucide-react';
import { sameEmployer } from './types';
import type { ApplicationOption, Contact, ReferralRequest, RequestPatch, Stage } from './types';

type TrackerProps = Readonly<{
  owner?: string;
  contacts: Contact[];
  requests: ReferralRequest[];
  applications: ApplicationOption[];
  onUpdate: (id: string, patch: RequestPatch) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}>;

const stages: Stage[] = ['draft', 'requested', 'referred', 'applied', 'interview'];
const control = 'block mt-1 min-h-11 w-full rounded-lg border border-gray-300 bg-white px-2 text-sm text-gray-900 focus:ring-1 focus:ring-[#861F41]';
const action = 'inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-[#861F41] hover:underline';

function Draft({ employer, jobTitle }: Readonly<{ employer: string; jobTitle?: string }>) {
  const role = jobTitle ? `the ${jobTitle} role` : 'a role';
  const [text, setText] = useState(`Hi! I'm interested in ${role} at ${employer}. Would you be open to referring me? I'd be happy to share my resume and more details. Thank you!`);
  const [message, setMessage] = useState('');

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setMessage('Copied. Nothing was sent.');
    } catch {
      setMessage('Select the text above and copy it manually.');
    }
  }

  return (
    <details className="text-sm">
      <summary className="cursor-pointer py-3 font-medium text-[#861F41]">Review draft</summary>
      <textarea aria-label="Referral message" className={control + ' py-2'} rows={4} value={text}
        onChange={event => { setText(event.target.value); setMessage(''); }} />
      <button type="button" className={action} onClick={copy} disabled={!text.trim()}>
        <Copy className="size-4" aria-hidden="true" /> Copy draft
      </button>
      <output className="text-gray-600">{message}</output>
    </details>
  );
}

type RowProps = Pick<TrackerProps, 'owner' | 'applications' | 'onUpdate' | 'onDelete'> & {
  contact: Contact;
  request: ReferralRequest;
  today: string;
};

function RequestRow({ owner, contact, request, applications, today, onUpdate, onDelete }: Readonly<RowProps>) {
  const [stage, setStage] = useState(request.stage);
  const [applicationId, setApplicationId] = useState(request.application_id);
  const [date, setDate] = useState(request.follow_up_on ?? '');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const matches = applications.filter(app => sameEmployer(app.company_name, contact.employer));
  const role = matches.find(app => app.id === applicationId);
  const due = request.follow_up_on;
  const patch: RequestPatch = {};
  if (stage !== request.stage) patch.stage = stage;
  if (applicationId !== request.application_id) patch.application_id = applicationId;
  if ((date || null) !== due) patch.follow_up_on = date || null;

  async function run(operation: () => Promise<void>) {
    setBusy(true);
    setError(false);
    try {
      await operation();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <li className="p-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 break-words">
          <h3 className="font-semibold text-gray-900">{contact.employer}</h3>
          <p className="text-sm text-gray-600">{contact.contact_value}</p>
        </div>
        {due && due <= today && (
          <span className="rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-800">
            {due === today ? 'Due today' : 'Overdue'}
          </span>
        )}
      </div>
      <fieldset className="mt-3 grid min-w-0 gap-3 text-sm text-gray-700 sm:grid-cols-[1fr_2fr_1.3fr]" disabled={busy}>
        <legend className="sr-only">Request for {contact.employer}</legend>
        <label><span>Stage</span>
          <select className={control} value={stage} onChange={event => setStage(event.target.value as Stage)}>
            {stages.map(value => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}
          </select>
        </label>
        <label className="min-w-0"><span>Application</span>
          <select className={control} value={applicationId ?? ''}
            onChange={event => setApplicationId(event.target.value ? Number(event.target.value) : null)}>
            <option value="">No application linked</option>
            {applicationId !== null && !role && <option value={applicationId} disabled>Linked application unavailable</option>}
            {matches.map(app => <option key={app.id} value={app.id}>{app.job_title} (#{app.id})</option>)}
          </select>
        </label>
        <label><span>Follow up</span>
          <input type="date" className={control} value={date} onChange={event => setDate(event.target.value)} />
        </label>
      </fieldset>
      <Draft key={applicationId} employer={contact.employer} jobTitle={role?.job_title} />
      {error && <p role="alert" className="text-sm text-red-800">Could not change the request. Please try again.</p>}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {confirming ? (
          <>
            <span className="text-sm text-gray-700">Delete this request and keep the contact?</span>
            <button type="button" className={action} disabled={busy} onClick={() => setConfirming(false)}>Cancel</button>
            <button type="button" className={action} disabled={busy} onClick={() => run(() => onDelete(request.id))}>Confirm deletion</button>
          </>
        ) : (
          <>
            <button type="button" className="min-h-11 text-sm text-gray-600 hover:underline" disabled={busy}
              onClick={() => setConfirming(true)}>Delete request</button>
            {Object.keys(patch).length > 0 && (
              <button type="button" className="min-h-11 rounded-lg bg-[#861F41] px-4 text-sm font-medium text-white disabled:opacity-60"
                disabled={busy} onClick={() => run(() => onUpdate(request.id, patch))}>Save changes</button>
            )}
          </>
        )}
      </div>
    {owner && <Panel title="Role, resume and message"><ReferralResume key={request.id} request={request.id} employer={contact.employer} owner={owner} application={request.application_id}/></Panel>}
    </li>
  );
}

//= openspec/changes/add-referral-manager/specs/referral-manager/spec.md#requirement-request-tracking
//# Users SHALL be able to change stages, link applications, see follow-ups and conversion counts, and copy a draft without sending it.
export function RequestTracker({ owner, contacts, requests, applications, onUpdate, onDelete }: TrackerProps) {
  const [today, setToday] = useState(localDay);
  useEffect(() => {
    const timer = window.setInterval(() => setToday(localDay()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const owners = new Map(contacts.map(contact => [contact.id, contact]));
  const sent = requests.filter(r => r.stage !== 'draft').length;
  const referred = requests.filter(r => ['referred', 'applied', 'interview'].includes(r.stage)).length;
  const interviews = requests.filter(r => r.stage === 'interview').length;
  const sorted = [...requests].sort((a, b) =>
    (a.follow_up_on ?? '9999-12-31').localeCompare(b.follow_up_on ?? '9999-12-31'));

  return (
    <section aria-label="Referral requests" className="rounded-xl border border-gray-200 bg-white text-gray-900">
      <div className="border-b border-gray-200 p-4 sm:px-5">
        <h2 className="text-lg font-semibold">Referral requests</h2>
        {sent > 0 && (
          <p className="mt-1 text-sm text-gray-600">
            {referred} of {sent} requests reached referral or later ({Math.round(referred / sent * 100)}%). Interviews: {interviews}.
          </p>
        )}
      </div>
      {requests.length === 0 && <p className="p-5 text-sm text-gray-600">Create a request to track your first follow-up.</p>}
      <ul className="divide-y divide-gray-200">
        {sorted.map(request => {
          const contact = owners.get(request.contact_id);
          if (!contact) return <li key={request.id} className="p-4 text-sm text-gray-600">Contact unavailable. Refresh to retry.</li>;
          return <RequestRow owner={owner} key={request.id} contact={contact} request={request}
            applications={applications} today={today} onUpdate={onUpdate} onDelete={onDelete} />;
        })}
      </ul>
    </section>
  );
}
