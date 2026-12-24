import { useEffect, useState } from 'react';
import { BriefcaseBusiness, Search, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { listOpportunities, type JobOption } from '../services/resumeOpportunity';

interface Props {
  userId: string;
  current: string;
  dirty: boolean;
  discard: () => void;
  review: () => void;
}

const action = 'rounded-md border border-gray-300 px-3 py-2 text-sm font-medium hover:bg-gray-50';

//= openspec/changes/improve-resume-workflows/specs/resume-workflows/spec.md#requirement-job-selection
//# ResumeGPT SHALL open owner-scoped opportunities by ID and let users retain, save or discard edits before switching.
export function JobPicker(props: Readonly<Props>) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button type="button" aria-expanded={open} className={action + ' inline-flex items-center gap-2 bg-white'}
        onClick={() => setOpen(!open)}>
        <BriefcaseBusiness aria-hidden="true" className="size-4" />
        {props.current === '/resumegpt' ? 'Choose job' : 'Switch job'}
      </button>
      {open && <PickerPanel {...props} close={() => setOpen(false)} />}
    </div>
  );
}

function PickerPanel({ userId, current, dirty, discard, review, close }: Readonly<Props & { close: () => void }>) {
  const navigate = useNavigate();
  const [jobs, setJobs] = useState<JobOption[]>();
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState<JobOption>();
  useEffect(() => {
    let active = true;
    listOpportunities(userId).then(rows => {
      if (active) setJobs(rows);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [userId]);

  function choose(option: JobOption) {
    if (dirty) setPending(option);
    else navigate(option.href);
  }

  const matches = jobs?.filter(item => item.label.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <section aria-label="Choose a workspace" className="absolute right-0 z-20 mt-2 w-96 max-w-[calc(100vw-2rem)] space-y-3 rounded-xl border border-gray-200 bg-white p-4 shadow-lg">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">{pending ? 'Before switching jobs' : 'Applications and saved jobs'}</h2>
        <button type="button" aria-label="Close job picker" className="p-2" onClick={close}><X size={16} /></button>
      </div>
      {pending ? <>
        <p className="text-sm wrap-anywhere">Switch to {pending.label}? Kept edits are available until you leave or reload ResumeGPT.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="rounded-md bg-[#861F41] px-3 py-2 text-sm text-white"
            onClick={() => navigate(pending.href)}>Keep edits and switch</button>
          <button type="button" className={action} onClick={() => { close(); review(); }}>Review and save first</button>
          <button type="button" className={action} onClick={() => { discard(); navigate(pending.href); }}>Discard and switch</button>
        </div>
      </> : <>
        <label className="flex items-center gap-2 rounded-lg border border-gray-300 px-2">
          <Search aria-hidden="true" size={16} />
          <input className="min-w-0 flex-1 bg-transparent py-2 text-sm" type="search" aria-label="Search jobs"
            placeholder="Company or role" value={query} onChange={event => setQuery(event.target.value)} />
        </label>
        {current !== '/resumegpt' && <button type="button" className={action}
          onClick={() => choose({ href: '/resumegpt', label: 'Freeform comparison', detail: '' })}>Freeform comparison</button>}
        {failed && <p role="alert">Could not load jobs. Reopen to retry.</p>}
        {!jobs && !failed && <output>Loading jobs…</output>}
        {matches?.length === 0 && <p className="text-sm">No matching jobs</p>}
        <ul className="max-h-60 divide-y divide-gray-200 overflow-y-auto">
          {matches?.map(item => (
            <li key={item.href}>
              <button type="button" disabled={current === item.href} onClick={() => choose(item)}
                className="w-full rounded px-2 py-3 text-left text-sm wrap-anywhere hover:bg-gray-50 disabled:opacity-60">
                <span className="block font-semibold">{item.label}</span>
                <span className="text-xs text-gray-600">{item.detail}{current === item.href && ' · Current'}</span>
              </button>
            </li>
          ))}
        </ul>
      </>}
    </section>
  );
}
