import { useContext, useState } from 'react';
import { VerifiedOwner } from '../components/auth/verifiedOwner';
import { supabase } from '../lib/supabase';
import { verifyOriginal, type HistoryRow } from './events';
import { button, download } from './ui';

type EventFile = Pick<HistoryRow, 'id' | 'application_id' | 'version_id' | 'file_name' | 'checksum'>;

async function verifyChoice(owner: string, row: EventFile) {
  const { data, error } = await supabase.from('resume_confirmations')
    .select('user_id,application_id,resume_version_id,event_id,confirmed_file_event')
    .eq('user_id', owner).eq('application_id', row.application_id).single();
  if (error || data?.user_id !== owner || data.application_id !== row.application_id ||
      data.resume_version_id !== row.version_id || data.event_id !== row.id || data.confirmed_file_event !== row.id) {
    throw new Error('File choice changed');
  }
}

async function readOriginal(owner: string, row: EventFile) {
  if (!row.checksum || !row.file_name) throw new Error('Original unavailable');
  const { data, error } = await supabase.from('resume_events')
    .select('id,user_id,application_id,version_id,file_name,checksum,document')
    .eq('user_id', owner).eq('application_id', row.application_id).eq('id', row.id).single();
  if (error || data?.user_id !== owner || data.application_id !== row.application_id || data.id !== row.id ||
      data.version_id !== row.version_id || data.file_name !== row.file_name || data.checksum !== row.checksum || !data.document) {
    throw new Error('Original unavailable');
  }
  return verifyOriginal(data.document, row.checksum);
}

//= openspec/changes/align-application-dashboard/specs/align-application-dashboard/spec.md#requirement-original-delivery
//# The dashboard SHALL fetch an original only on explicit request and deliver only the selected, checksum-verified event file while its owner, application and submission remain current.
export function OriginalDownload({ owner, row, submitted = false }: Readonly<{ owner: string; row: EventFile; submitted?: boolean }>) {
  const account = useContext(VerifiedOwner);
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const filename = row.file_name;
  async function retrieve(trigger: HTMLButtonElement) {
    if (!filename || state === 'busy') return;
    setState('busy');
    try {
      // A version-only confirmation may point to an inferred event. Check explicit choice
      // before reading bytes, then again in case it changed during the download.
      if (submitted) await verifyChoice(owner, row);
      if (!trigger.isConnected) return;
      const file = await readOriginal(owner, row);
      if (!trigger.isConnected) return;
      if (submitted) await verifyChoice(owner, row);
      if (account) {
        const { data, error } = await supabase.auth.getSession();
        if (error || account.id !== owner || data.session?.user.id !== owner) throw new Error('Session changed');
      }
      // The keyed panel destroys this particular button even on a return to the same event.
      if (!trigger.isConnected) return;
      download(file, filename);
      setState('idle');
    } catch {
      if (trigger.isConnected) setState('failed');
    }
  }
  return (
    <div>
      <button type="button" className={button + ' max-w-full wrap-anywhere'} disabled={state === 'busy'}
        onClick={event => void retrieve(event.currentTarget)}>
        Download original · {filename}
      </button>
      {state === 'busy' && <p role="status">Checking original…</p>}
      {state === 'failed' && <p role="alert">Unable to verify or download original. Retry.</p>}
    </div>
  );
}
