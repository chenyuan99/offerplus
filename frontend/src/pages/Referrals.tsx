import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { LockKeyhole, Plus, Upload } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { OwlfferLoader } from '../components/OwlfferLoader';
import { ContactEditor, ContactRow, primary, secondary } from '../referrals/Contacts';
import { ReferralImport } from '../referrals/ReferralImport';
import { RequestTracker } from '../referrals/RequestTracker';
import { createDraft, loadDirectory, removeRecord, saveContact, updateRequest } from '../referrals/repository';
import type { Contact, Directory } from '../referrals/types';

type Entry = { employer: string; applicationId?: number };
type Panel = 'contacts' | 'requests' | 'import' | 'edit';

export default function Referrals() {
  const { user, loading } = useAuth();
  if (loading || !user) return <OwlfferLoader mood="waiting" message="Checking account…" />;
  return <Workspace key={user.id} owner={user.id} />;
}

function Workspace({ owner }: Readonly<{ owner: string }>) {
  const { state } = useLocation();
  const navigate = useNavigate();
  const entry = useRef<Entry>({
    employer: typeof state?.employer === 'string' ? state.employer.trim() : '',
    applicationId: Number(state?.applicationId) || undefined,
  }).current;
  const [version, setVersion] = useState(0);
  const [directory, setDirectory] = useState<Directory>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (state) void navigate('/referrals', { replace: true, state: null });
  }, [navigate, state]);

  useEffect(() => {
    let active = true;
    setFailed(false);
    setDirectory(undefined);
    void loadDirectory(owner).then(
      data => { if (active) setDirectory(data); },
      () => { if (active) setFailed(true); }
    );
    return () => { active = false; };
  }, [owner, version]);

  if (failed) return (
    <div role="alert" className="space-y-3 text-center">
      <p>Could not load your referrals. Your contacts and requests are unavailable.</p>
      <button type="button" className={secondary} onClick={() => setVersion(n => n + 1)}>Try again</button>
    </div>
  );
  if (!directory) return <OwlfferLoader mood="waiting" message="Loading your referrals…" />;
  return <Manager owner={owner} entry={entry} data={directory} setData={setDirectory}
    onImported={() => setVersion(n => n + 1)} imported={version > 0} />;
}

interface ManagerProps {
  owner: string;
  entry: Entry;
  data: Directory;
  setData: Dispatch<SetStateAction<Directory | undefined>>;
  onImported: () => void;
  imported: boolean;
}

//= openspec/changes/add-referral-manager/specs/referral-manager/spec.md#requirement-private-workspace
//# The workspace SHALL allow signed-in users to add, find and remove private contacts and create draft requests for matching applications.
function Manager({ owner, entry, data, setData, onImported, imported }: Readonly<ManagerProps>) {
  const { contacts, requests, applications } = data;
  const [panel, setPanel] = useState<Panel>(entry.employer || imported || !requests.length ? 'contacts' : 'requests');
  const [editing, setEditing] = useState<Contact>();
  const [query, setQuery] = useState(entry.employer);
  const [notice, setNotice] = useState('');
  const search = query.trim().toLowerCase();
  const visible = contacts.filter(c => [c.employer, c.contact_value, c.notes].some(s => s?.toLowerCase().includes(search)));

  function change(apply: (current: Directory) => Directory) {
    setData(current => current && apply(current));
  }

  function open(next: Panel, contact?: Contact) {
    setEditing(contact);
    setPanel(next);
    setNotice('');
  }

  async function save(fields: Omit<Contact, 'id'>) {
    const saved = await saveContact(owner, fields, editing?.id);
    change(current => ({ ...current, contacts: [saved, ...current.contacts.filter(c => c.id !== saved.id)] }));
    setQuery('');
    open('contacts');
    setNotice('Contact saved. Choose a role or create a draft without a link.');
  }

  async function draft(contactId: string, applicationId: number | null) {
    const saved = await createDraft(owner, contactId, applicationId);
    change(current => ({ ...current, requests: [saved, ...current.requests] }));
    open('requests');
    setNotice('Draft created. Review and copy it when you’re ready. Nothing has been sent.');
  }

  async function removeContact(id: string) {
    await removeRecord(owner, 'referral_contacts', id);
    change(current => ({ ...current, contacts: current.contacts.filter(c => c.id !== id),
      requests: current.requests.filter(r => r.contact_id !== id) }));
    setNotice('Contact and linked requests deleted.');
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5 text-gray-900">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Referrals</h1>
          <p className="mt-2 flex items-center gap-2 text-sm text-gray-600">
            <LockKeyhole className="size-4" aria-hidden="true" /> Only you can see your contacts and requests.
          </p>
        </div>
        {(panel === 'contacts' || panel === 'requests') && <div className="flex flex-wrap gap-2">
          <button type="button" className={secondary} onClick={() => open('import')}><Upload size={16} /> Import Markdown</button>
          <button type="button" className={primary} onClick={() => open('edit')}><Plus size={16} /> Add contact</button>
        </div>}
      </header>
      {panel === 'import' && <ReferralImport userId={owner} onImported={onImported} onClose={() => open('contacts')} />}
      {panel === 'edit' && <ContactEditor contact={editing} employer={entry.employer}
        linked={requests.some(r => r.contact_id === editing?.id)} onSave={save} onCancel={() => open('contacts')} />}
      {(panel === 'contacts' || panel === 'requests') && <div className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={panel === 'contacts'} className={panel === 'contacts' ? primary : secondary}
          onClick={() => open('contacts')}>Contacts ({contacts.length})</button>
        <button type="button" aria-pressed={panel === 'requests'} className={panel === 'requests' ? primary : secondary}
          onClick={() => open('requests')}>Requests ({requests.length})</button>
      </div>}
      {notice && <output className="block text-sm text-gray-700">{notice}</output>}
      {panel === 'contacts' && <section className="rounded-xl border border-gray-200 bg-white">
        <div className="border-b border-gray-200 p-4">
          <input className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
            type="search" autoComplete="off" aria-label="Search contacts" placeholder="Search employer, contact or notes"
            value={query} onChange={e => setQuery(e.target.value)} />
        </div>
        {visible.length === 0 && <p className="p-6 text-gray-600">
          {search ? 'No matching contacts. Change the search or add a contact.' : 'Add your first contact or import a Markdown list to start a referral request.'}
        </p>}
        <ul className="divide-y divide-gray-200">
          {visible.map(contact => <ContactRow key={contact.id} contact={contact} applications={applications}
            preferredId={entry.applicationId} requestCount={requests.filter(r => r.contact_id === contact.id).length}
            onEdit={() => open('edit', contact)} onDraft={id => draft(contact.id, id)}
            onDelete={() => removeContact(contact.id)} />)}
        </ul>
      </section>}
      {panel === 'requests' && <RequestTracker {...data} owner={owner}
        onUpdate={async (id, patch) => {
          const saved = await updateRequest(owner, id, patch);
          change(current => ({ ...current, requests: current.requests.map(r => r.id === id ? saved : r) }));
          setNotice('Request updated.');
        }}
        onDelete={async id => {
          await removeRecord(owner, 'referral_requests', id);
          change(current => ({ ...current, requests: current.requests.filter(r => r.id !== id) }));
          setNotice('Request deleted.');
        }} />}
    </div>
  );
}
