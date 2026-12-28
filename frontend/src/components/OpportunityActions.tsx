import { useState } from 'react';
import { Link } from 'react-router-dom';
import { opportunityHref, saveOpportunity, setConfirmation, type Opportunity } from '../services/resumeOpportunity';

interface Props {
  job: Opportunity;
  userId: string;
  description: string;
  versionId: string | null;
  onSaved?: (description: string, versionId: string | null) => void;
  confirmedId?: string | null;
  onConfirmed?: (id: string | null) => void;
}

const action = 'rounded-md border border-gray-300 px-3 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-50';

export function OpportunityActions({ job, userId, description, versionId, onSaved, onConfirmed, confirmedId }: Readonly<Props>) {
  const [saved, setSaved] = useState({ description: job.description, versionId: job.draftId });
  const [localConfirmation, setLocalConfirmation] = useState(job.confirmedId);
  const confirmed = confirmedId === undefined ? localConfirmation : confirmedId;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const changed = description !== saved.description;
  const bookmark = job.applicationId === null;
  const target = bookmark ? { savedJobId: job.savedJobId } : { applicationId: job.applicationId };
  const canSave = changed || (bookmark && saved.versionId !== versionId);

  async function save() {
    setBusy(true);
    setError('');
    try {
      await saveOpportunity(userId, job, description, bookmark ? versionId : null);
      setSaved({ description, versionId });
      onSaved?.(description, versionId);
    } catch {
      setError('Could not save the job. Your edits are still here.');
    } finally {
      setBusy(false);
    }
  }

  async function confirmVersion(next: string | null) {
    if (!job.applicationId) return;
    const question = next
      ? 'Confirm you already submitted the selected resume text for ' + job.title + ' at ' + job.company + '? This replaces any previous confirmation. Nothing will be sent.'
      : 'Clear the submission confirmation for this application?';
    if (!window.confirm(question)) return;
    setBusy(true);
    setError('');
    try {
      await setConfirmation(userId, job.applicationId, next);
      setLocalConfirmation(next);
      onConfirmed?.(next);
    } catch {
      setError('Could not update confirmation. Reload to verify the submitted version.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-lg bg-gray-50 p-4 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <button className={action} type="button" disabled={busy || !canSave} onClick={() => void save()}>
          {bookmark ? 'Save description and version to job' : 'Save job description'}
        </button>
        <output>{canSave ? 'Unsaved job changes' : 'Job is up to date'}</output>
      </div>
      {!versionId && <p>Select or save a resume version to continue with JobGPT{bookmark ? '.' : ' or confirm a submission.'}</p>}
      {changed && versionId && <p>Save the description for JobGPT and submission history.</p>}
      <div className="flex flex-wrap items-center gap-3">
        {versionId && !changed && !busy && (
          <Link className="font-semibold text-[#861F41] hover:underline" to={opportunityHref('jobgpt', target, versionId)}>Continue in JobGPT →</Link>
        )}
        {!bookmark && versionId && confirmed !== versionId && (
          <button type="button" className={action} disabled={busy || changed} onClick={() => void confirmVersion(versionId)}>
            Confirm I submitted this version
          </button>
        )}
        {confirmed && <>
          <span>{confirmed === versionId ? 'This version is confirmed as submitted.' : 'Another version is confirmed as submitted.'}</span>
          <button type="button" className="underline" disabled={busy} onClick={() => void confirmVersion(null)}>Clear confirmation</button>
        </>}
      </div>
      {error && <p role="alert" className="text-red-700">{error}</p>}
    </div>
  );
}
