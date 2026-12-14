import { useState, type FormEvent } from 'react';
import { sameEmployer, type ApplicationOption, type Contact } from './types';

const input = 'mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900';
export const primary = 'inline-flex items-center justify-center gap-2 rounded-lg bg-[#861F41] px-4 py-2 text-sm font-semibold text-white hover:bg-[#691832] disabled:opacity-50';
export const secondary = 'inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50';

interface EditorProps {
  contact?: Contact;
  employer: string;
  linked: boolean;
  onSave: (fields: Omit<Contact, 'id'>) => Promise<void>;
  onCancel: () => void;
}

export function ContactEditor({ contact, employer, linked, onSave, onCancel }: Readonly<EditorProps>) {
  const [channel, setChannel] = useState(contact?.channel ?? 'email');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key: string) => {
      const field = form.get(key);
      return typeof field === 'string' ? field.trim() : '';
    };
    const fields = { employer: value('employer'), channel, contact_value: value('value'), notes: value('notes') || null };
    if (!fields.employer || !fields.contact_value) {
      setError('Enter an employer and a way to reach this contact.');
      return;
    }
    setBusy(true);
    try {
      await onSave(fields);
    } catch {
      setError('Could not save. Check for an existing contact and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} autoComplete="off" className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold">{contact ? 'Edit contact' : 'Add contact'}</h2>
      <fieldset disabled={busy} className="mt-4 grid gap-4 text-sm font-medium sm:grid-cols-2">
        <label><span>Employer</span>
          <input className={input} name="employer" required maxLength={200} readOnly={linked}
            defaultValue={contact?.employer ?? employer} />
          {linked && <span className="text-xs text-gray-500">This employer has linked requests.</span>}
        </label>
        <label><span>Channel</span>
          <select className={input} value={channel} onChange={event => setChannel(event.target.value)}>
            <option value="email">Email</option><option value="wechat">WeChat</option>
            <option value="linkedin">LinkedIn</option><option value="other">Other</option>
          </select>
        </label>
        <label><span>Contact detail</span>
          <input className={input} name="value" type={channel === 'email' ? 'email' : 'text'}
            defaultValue={contact?.contact_value} required maxLength={500} />
        </label>
        <label><span>Private notes</span>
          <input className={input} name="notes" defaultValue={contact?.notes ?? ''} maxLength={2000} />
        </label>
      </fieldset>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <div className="mt-4 flex gap-2">
        <button type="submit" className={primary} disabled={busy}>Save contact</button>
        <button type="button" className={secondary} disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

interface RowProps {
  contact: Contact;
  applications: ApplicationOption[];
  preferredId?: number;
  requestCount: number;
  onEdit: () => void;
  onDraft: (id: number | null) => Promise<void>;
  onDelete: () => Promise<void>;
}

export function ContactRow({ contact, applications, preferredId, requestCount, onEdit, onDraft, onDelete }: Readonly<RowProps>) {
  const roles = applications.filter(role => sameEmployer(role.company_name, contact.employer));
  const [selected, setSelected] = useState(roles.find(role => role.id === preferredId)?.id ?? null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setFailed(false);
    try { await action(); } catch { setFailed(true); } finally { setBusy(false); }
  }

  return (
    <li className="space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 break-words">
          <h3 className="font-semibold">{contact.employer}</h3>
          <p className="text-sm text-gray-700"><span className="capitalize">{contact.channel}</span> · {contact.contact_value}</p>
          {contact.notes && <p className="mt-1 text-sm text-gray-500">{contact.notes}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select className={input + ' mt-0 sm:w-60'} aria-label="Link application" value={selected ?? ''}
            disabled={busy} onChange={e => setSelected(e.target.value ? Number(e.target.value) : null)}>
            <option value="">No application linked</option>
            {roles.map(role => <option key={role.id} value={role.id}>{role.job_title} · #{role.id}</option>)}
          </select>
          <button type="button" className={primary} disabled={busy} onClick={() => void run(() => onDraft(selected))}>Create draft</button>
          <button type="button" className={secondary} disabled={busy} onClick={onEdit}>Edit</button>
          <button type="button" className={secondary} disabled={busy} onClick={() => setConfirm(true)}>Delete</button>
        </div>
      </div>
      {confirm && <div className="flex flex-wrap items-center gap-3 text-sm">
        <p>Delete this contact and all linked requests ({requestCount})? Applications will stay.</p>
        <button type="button" className="font-semibold text-red-700" disabled={busy} onClick={() => void run(onDelete)}>Confirm deletion</button>
        <button type="button" className={secondary} disabled={busy} onClick={() => setConfirm(false)}>Cancel</button>
      </div>}
      {failed && <p role="alert" className="text-sm text-red-700">Could not complete the change. Try again.</p>}
    </li>
  );
}
