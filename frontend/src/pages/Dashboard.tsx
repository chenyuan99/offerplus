import { VerifiedOwner } from '../components/auth/verifiedOwner';
import { Outcomes, Timeline } from '../career/History';
import { Panel, useRead } from '../career/ui';
import { OriginalDownload } from '../career/OriginalDownload';
import { useContext, useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Archive, CalendarClock, Plus, Search, ChevronDown, ChevronLeft, ChevronRight, AlertCircle } from 'lucide-react';
import type { Application, ApplicationStatus } from '../types/supabase';
import { supabase } from '../lib/supabase';
import { OwlfferLoader } from '../components/OwlfferLoader';
import { Owlffer } from '../components/Owlffer';
import { ApplicationNotice } from '../components/ApplicationNotice';
import { useCooldowns } from '../hooks/useCooldowns';
import { cooldownTag, findCooldown, type Cooldown } from '../utils/cooldowns';
import { SimplifyImport } from '../components/SimplifyImport';
import { CompanyLogo } from '../components/CompanyLogo';
import { companies } from '../interview/companies';
import { applicationEmployer } from '../utils/companyLogo';

import { displayDate, website } from '../utils/applicationTracker';
import { getStatusStyle } from '../lib/applicationStatus';
import { opportunityHref } from '../services/resumeOpportunity';

type Version = { id: string; name: string; user_id: string };
type Confirmation = { application_id: number; event_id: string | null; resume_versions: Version };
type TrackedApplication = Application & {
  resume_opportunities?: { application_id: number } | null;
  application_resume_versions?: { resume_versions: Version } | null;
  resume_confirmations?: Confirmation | null;
};

const ITEMS_PER_PAGE = 10;
const FILTERS = ['', 'applied', 'in_progress', 'oa', 'vo', 'interview', 'offer', 'rejected'] as const;
type Filter = typeof FILTERS[number];

function statusGroup(status: ApplicationStatus): Exclude<Filter, ''> {
  return status === 'accepted' ? 'offer' : status;
}

function selectedFilter(status: string | null): Filter {
  if (status === 'accepted') return 'offer';
  return FILTERS.find(value => value === status) ?? '';
}

function filterLabel(value: Filter) {
  if (!value) return 'All';
  return value === 'offer' ? 'Offers' : getStatusStyle(value).label;
}

//= openspec/changes/align-application-dashboard/specs/align-application-dashboard/spec.md#requirement-status-counts
//# The dashboard SHALL count each searched application once in its current or archived list before status filtering and pagination, grouping accepted and offer under Offers.
function searchApplications(applications: TrackedApplication[], search: string, status: Filter) {
  const term = search.trim().toLowerCase();
  const counts = new Map<Filter, number>();
  const matches: TrackedApplication[] = [];
  for (const app of applications) {
    if (term && ![app.job_title, app.company_name, app.company_link].some(value => value?.toLowerCase().includes(term))) {
      continue;
    }
    const group = statusGroup(app.status);
    counts.set(group, (counts.get(group) ?? 0) + 1);
    counts.set('', (counts.get('') ?? 0) + 1);
    if (!status || group === status) matches.push(app);
  }
  const filters = FILTERS.map(value => ({ value, label: filterLabel(value), count: counts.get(value) ?? 0 }));
  return { matches, filters };
}

async function loadApplications(archived: boolean, owner: string) {
  try {
    const read = <Columns extends string,>(columns: Columns) => {
      return supabase.from('applications').select(columns)
        .eq('is_archived', archived).eq('user_id', owner).order('date_applied', { ascending: false });
    };
    const fields = 'id,user_id,company_name,company_link,job_title,job_link,status,date_applied,created_at,updated_at';
    const response = await read(`${fields},resume_opportunities(application_id),application_resume_versions(resume_versions(id,name,user_id))`);
    if (!response.error) return response;
    return await read(fields);
  } catch (error) {
    return { data: null, error };
  }
}

function singleRelation<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value.length === 1 ? value[0] : null;
  return value ?? null;
}

// Resume metadata is optional. A missing relationship or slow response must
// never block the tracker, including during a database rollout.
async function loadConfirmations(userId: string): Promise<Confirmation[] | null> {
  try {
    const { data, error } = await supabase.from('resume_confirmations')
      .select('user_id,application_id,resume_version_id,event_id,resume_versions(id,name,user_id)').eq('user_id', userId);
    if (error || !data) return null;
    return data.map(row => {
      const version = singleRelation(row.resume_versions);
      if (row.user_id !== userId || version?.user_id !== userId || version.id !== row.resume_version_id) {
        throw new Error('Submission unavailable');
      }
      return { application_id: row.application_id, event_id: row.event_id, resume_versions: version };
    });
  } catch {
    return null;
  }
}

//= openspec/changes/align-application-dashboard/specs/align-application-dashboard/spec.md#requirement-application-list
//# The dashboard SHALL expose Edit for each role on phones and count pending applications separately from offers received.
//= openspec/changes/integrate-owlffer-web/specs/website-mascot/spec.md#requirement-welcome-and-empty-state
//# The website SHALL greet visitors and reserve the calm owl for a successfully loaded, empty, unfiltered tracker.
//= openspec/changes/archive-unanswered-applications/specs/application-archive/spec.md#requirement-archive-access
//# The dashboard SHALL exclude archived roles from default lists and counts and let owners search and restore them without losing application data.
export function Dashboard() {
  const archived = new URLSearchParams(useLocation().search).get('view') === 'archive';
  const account = useContext(VerifiedOwner)?.id;
  if (!account) return null;
  return <ApplicationList key={account + ':' + archived} archived={archived} account={account} />;
}

function ApplicationList({ archived, account }: Readonly<{ archived: boolean; account: string }>) {
  const [selection, setSelection] = useState<{ key: string; id: number } | null>(null);
  const [reading, setReading] = useState(true);
  const [restoring, setRestoring] = useState<number | null>(null);
  const [restoreMessage, setRestoreMessage] = useState('');
  const [applications, setApplications] = useState<TrackedApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [resumeUnavailable, setResumeUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const { cooldowns, unavailable: cooldownsUnavailable } = useCooldowns();
  const location = useLocation();
  // Returning to a history entry must not reopen a previously dismissed private panel.
  if (selection && selection.key !== location.key) setSelection(null);
  const expanded = selection?.id;
  const navigate = useNavigate();
  const params = new URLSearchParams(location.search);
  const statusFilter = selectedFilter(params.get('status'));
  const [pagination, setPagination] = useState({ key: location.key, page: 1 });
  const currentPage = pagination.key === location.key ? pagination.page : 1;
  function setCurrentPage(page: number) {
    setSelection(null);
    setPagination({ key: location.key, page });
  }

  //= openspec/changes/align-application-dashboard/specs/align-application-dashboard/spec.md#requirement-status-navigation
  //# The dashboard SHALL synchronize the selected status with the URL on desktop and in the native phone select, preserve other parameters and let users clear both filters from empty results.
  function selectStatus(value: Filter) {
    setCurrentPage(1);
    if (value === statusFilter) return;
    if (value) params.set('status', value);
    else params.delete('status');
    navigate({ search: params.toString(), hash: location.hash });
  }

  // A slower earlier load must not overwrite a newer refresh with an empty state.
  const latestLoad = useRef(0);
  const attachConfirmations = useCallback(async (load: number, owner: string) => {
    const rows = await loadConfirmations(owner);
    if (load !== latestLoad.current) return;
    setResumeUnavailable(rows === null);
    const byId = new Map(rows?.map(row => [row.application_id, row]));
    setApplications(current => current.map(app => ({ ...app, resume_confirmations: byId.get(app.id) ?? null })));
  }, []);

  const readApplications = useCallback(() => {
    const load = ++latestLoad.current;
    return loadApplications(archived, account).then(({ data, error }) => {
      if (load !== latestLoad.current) return;
      if (error || !data || data.some((row: TrackedApplication) => {
        const draft = row.application_resume_versions?.resume_versions;
        return row.user_id !== account || (draft && draft.user_id !== account);
      })) {
        setError('Failed to fetch applications');
        setApplications([]);
      } else {
        setApplications(data);
        setError(null);
        setResumeUnavailable(false);
        if (data.length) void attachConfirmations(load, account);
      }
      setReading(false);
      setLoading(false);
    });
  }, [account, archived, attachConfirmations]);

  const fetchApplications = useCallback(() => {
    setSelection(null);
    setReading(true);
    return readApplications();
  }, [readApplications]);

  useEffect(() => {
    void readApplications();
    window.addEventListener('focus', fetchApplications);
    return () => {
      latestLoad.current += 1;
      window.removeEventListener('focus', fetchApplications);
    };
  }, [fetchApplications, readApplications]);

  const restore = async (app: TrackedApplication) => {
    setRestoring(app.id);
    setRestoreMessage('');
    try {
      const { data, error } = await supabase.from('applications')
        .update({ archive_exempt: true })
        .eq('id', app.id).eq('user_id', app.user_id).eq('is_archived', true)
        .select('id').single();
      if (error || !data) throw new Error('Restore failed');
      setApplications(rows => rows.filter(row => row.id !== app.id));
      setRestoreMessage(`Restored ${app.job_title || 'application'} at ${applicationEmployer(app) || 'Company'} to Applications.`);
      await fetchApplications();
    } catch {
      setRestoreMessage('Could not restore this application. Refresh and try again.');
    } finally {
      setRestoring(null);
    }
  };

  //= openspec/changes/animate-application-loading/specs/tracker-loading/spec.md#requirement-loading-applications
  //# The web and iOS trackers SHALL pair the waiting owl with loading text while fetching applications and remove the loader on success or failure.
  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <OwlfferLoader mood="waiting" size="large" message="Loading applications…" className="text-gray-600" />
      </div>
    );
  }

  const { matches, filters } = searchApplications(applications, search, statusFilter);
  const totalPages = Math.ceil(matches.length / ITEMS_PER_PAGE);
  const page = Math.min(currentPage, Math.max(1, totalPages));
  const paginatedApplications = matches.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);

  //= openspec/changes/align-application-dashboard/specs/align-application-dashboard/spec.md#requirement-dashboard-controls
  //# The dashboard SHALL place Import from Simplify beside Add application and confirmed outcomes after the application list, keeping search and counted status filters without Stats, duplicate Saved jobs, Reapply or manual Refresh controls.
  return (
    <div className="min-h-screen bg-gray-50 py-8 sm:py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <ApplicationHeader archived={archived} restoreMessage={restoreMessage} onImported={() => {
          setCurrentPage(1);
          void fetchApplications();
        }} />
        <ApplicationNotice key={location.key} />
        {/* Error Alert */}
        {error && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg flex items-start">
            <AlertCircle className="h-5 w-5 text-red-600 mr-3 shrink-0 mt-0.5" />
            <p role="alert" className="text-red-800">{error}</p>
            <button type="button" className="ml-3 underline text-red-800" onClick={() => void fetchApplications()}>Retry</button>
          </div>
        )}

        <div className="mb-5 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          {!error && (
            <div className="hidden flex-wrap gap-x-4 text-sm md:flex" role="group" aria-label="Application status">
              {filters.map(({ value, label, count }) => (
                <button key={value} type="button" aria-pressed={value === statusFilter} onClick={() => selectStatus(value)}
                  className={`min-h-11 border-b-2 font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#861F41] ${value === statusFilter
                    ? 'border-[#861F41] text-[#861F41]' : 'border-transparent text-gray-700'}`}>
                  {label} <span className="tabular-nums">{count}</span>
                </button>
              ))}
            </div>
          )}
          <div className="relative xl:w-72">
            <Search aria-hidden="true" className="absolute left-3 top-3 size-5 text-gray-600" />
            <input
              type="text"
              aria-label="Search by job title or company"
              placeholder="Job title or company"
              value={search}
              onChange={event => { setSearch(event.target.value); setCurrentPage(1); }}
              className="min-h-11 w-full pl-10 pr-4 py-2 placeholder:text-gray-600 border border-gray-300 rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#861F41] focus:border-[#861F41]"
            />
          </div>
          {!error && (
            <select aria-label="Application status" value={statusFilter}
              onChange={event => selectStatus(selectedFilter(event.target.value))}
              className="min-h-11 w-full rounded-md border border-gray-300 bg-white px-3 text-gray-900 focus:outline-hidden focus:ring-2 focus:ring-[#861F41] md:hidden">
              {filters.map(({ value, label, count }) => <option key={value} value={value}>{label} ({count})</option>)}
            </select>
          )}
        </div>

        {resumeUnavailable && (
          <p className="mb-3 text-sm text-gray-600">Submitted resumes are temporarily unavailable. ResumeGPT will open without job details.</p>
        )}
        {cooldownsUnavailable && (
          <p className="mb-3 text-sm text-gray-600">Employer cooldowns are temporarily unavailable. Check Reapply before applying again.</p>
        )}
        {/* Application list */}
        {(!error || applications.length > 0) && <div className="bg-white rounded-lg shadow-sm overflow-hidden">
          {paginatedApplications.length > 0 ? (
            <ul className="divide-y divide-gray-200">
              {paginatedApplications.map(app => (
                <ApplicationRow key={app.id} app={app} tone={getStatusStyle(app.status).className} cooldowns={cooldowns}
                  expanded={expanded === app.id}
                  onToggle={() => setSelection(expanded === app.id ? null : { key: location.key, id: app.id })}
                  restore={archived ? () => void restore(app) : undefined} restoring={restoring}
                  edit={() => navigate(`/edit/${app.id}`)}>
                  <ApplicationDetails key={JSON.stringify([account, app.id, app.resume_confirmations?.event_id,
                    app.resume_confirmations?.resume_versions.id, app.application_resume_versions?.resume_versions?.id])}
                    app={app} resumeUnavailable={resumeUnavailable} />
                </ApplicationRow>
              ))}
            </ul>
          ) : (
            <EmptyApplications reading={reading} archived={archived} search={search}
              statusFilter={statusFilter} clearFilters={() => { setSearch(''); selectStatus(''); }} />
          )}
        </div>}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="mt-6 flex flex-wrap justify-between items-center">
            <button
              onClick={() => setCurrentPage(Math.max(1, page - 1))}
              disabled={page === 1}
              className="flex items-center gap-1 px-1 sm:px-4 py-2 text-gray-700 disabled:text-gray-600 disabled:cursor-not-allowed hover:bg-gray-100 rounded-md transition-colors"
            >
              <ChevronLeft className="h-5 w-5" />
              <span>Previous</span>
            </button>

            <span className="text-sm text-gray-600">
              Page <span className="font-semibold">{page}</span> of <span className="font-semibold">{totalPages}</span>
            </span>

            <button
              onClick={() => setCurrentPage(Math.min(totalPages, page + 1))}
              disabled={page === totalPages}
              className="flex items-center gap-1 px-1 sm:px-4 py-2 text-gray-700 disabled:text-gray-600 disabled:cursor-not-allowed hover:bg-gray-100 rounded-md transition-colors"
            >
              <span>Next</span>
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        )}
        {!archived && applications.length > 0 && (
          <div className="mt-6">
            <Panel title="Confirmed outcomes by resume">
              <Outcomes owner={account} />
            </Panel>
          </div>
        )}
      </div>
    </div>
  );
}

function ApplicationHeader({ archived, restoreMessage, onImported }: Readonly<{
  archived: boolean;
  restoreMessage: string;
  onImported: () => void;
}>) {
  const navigate = useNavigate();
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-gray-900 sm:text-4xl">{archived ? 'Archived applications' : 'Applications'}</h1>
        <Link to={archived ? '/dashboard' : '/dashboard?view=archive'}
          className="ml-auto inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#861F41] hover:underline">
          <Archive aria-hidden="true" className="size-4" />
          {archived ? 'Back to applications' : 'View archive'}
        </Link>
        {!archived && (
          <div className="flex w-full flex-wrap items-center gap-2 text-sm sm:text-base lg:contents">
            <button type="button" aria-label="Add application" onClick={() => navigate('/add-application')}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#861F41] px-3 font-medium text-white hover:bg-[#621531] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#861F41]">
              <Plus aria-hidden="true" className="size-4" /><span>Add<span className="hidden min-[380px]:inline"> application</span></span>
            </button>
            <SimplifyImport onImported={onImported} />
          </div>
        )}
      </div>

      {archived && (
        <div className="mb-5 space-y-2 text-sm text-gray-600">
          <p>Applications move here after three months without a response. Restored applications stay on your main list.</p>
          <output className="block font-medium text-gray-900">{restoreMessage}</output>
        </div>
      )}
    </>
  );
}

//= openspec/changes/add-apple-web-sign-in/specs/apple-web/spec.md#requirement-tracker-isolation
//# Protected views SHALL discard state on account change and offer original-method guidance and sign-out only after a successful empty tracker read, with retry on failure.
//= openspec/changes/add-apple-web-sign-in/specs/apple-web/spec.md#requirement-empty-account
//# The unfiltered empty tracker SHALL show only verified current session details, omit unknown methods, and hide account guidance on pending or failed reads.
function EmptyApplications({ reading, archived, search, statusFilter, clearFilters }: Readonly<{
  reading: boolean;
  archived: boolean;
  search: string;
  statusFilter: Filter;
  clearFilters: () => void;
}>) {
  const navigate = useNavigate();
  const identity = useContext(VerifiedOwner);
  if (reading) return <OwlfferLoader mood="waiting" message="Loading applications…" />;
  if (search || statusFilter) {
    const activeFilters = [search && 'search', statusFilter && 'filter'].filter(Boolean);
    return (
      <div className="p-8 text-center wrap-anywhere">
        <p className="text-gray-600 mb-4">
          {search ? `No matches for “${search}”` : 'No applications match this filter'}
        </p>
        <button
          onClick={clearFilters}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#861F41] text-white rounded-md hover:bg-[#621531] transition-colors font-medium"
        >
          Clear {activeFilters.join(' and ')}
        </button>
      </div>
    );
  }
  if (archived) return <p className="p-12 text-center text-gray-600">No archived applications</p>;
  return (
    <div className="px-4 py-12 text-center sm:px-12">
      <div className="mb-3 flex justify-center"><Owlffer mood="calm" size={96} /></div>
      <p className="text-gray-600 mb-4">No applications found</p>
      {identity && (identity.email || identity.method) && (
        <p className="mb-2 wrap-anywhere text-sm font-medium text-gray-900">
          Signed in{identity.method && ' with ' + identity.method}{identity.email && ' as ' + identity.email}.
        </p>
      )}
      <p className="mb-4 text-sm text-gray-700">
        Expected to see applications?{' '}
        <button type="button" className="underline text-[#861F41]" onClick={() => void supabase.auth.signOut()}>Sign out</button>
        {' '}and try your original sign-in method.
      </p>
      <button
        onClick={() => navigate('/add-application')}
        className="inline-flex items-center gap-2 px-4 py-2 bg-[#861F41] text-white rounded-md hover:bg-[#621531] transition-colors font-medium"
      >
        <Plus className="h-5 w-5" />
        Add your first application
      </button>
    </div>
  );
}

function practiceTrack(title: string) {
  if (/\b(manager|director|lead|head)\b/i.test(title)) return 'leadership';
  if (/\b(data|analyst|analytics|sql|ml)\b/i.test(title)) return 'data';
  if (/\b(backend|infrastructure|platform|sre|systems)\b/i.test(title)) return 'systems';
  return 'engineering';
}

//= openspec/changes/connect-resume-opportunities/specs/resume-opportunities/spec.md#requirement-confirmed-submission
//# The dashboard SHALL show the confirmed resume text for an application independently of draft links.
async function submittedResume(owner: string, confirmation: Confirmation) {
  const { application_id, event_id, resume_versions: version } = confirmation;
  const { data, error } = await supabase.from('resume_confirmations')
    .select('user_id,application_id,resume_version_id,event_id,confirmed_file_event,resume_versions(id,user_id,resume_text),resume_events(id,user_id,application_id,version_id,kind,file_name,checksum,occurred_on)')
    .eq('user_id', owner).eq('application_id', application_id).eq('resume_version_id', version.id).single();
  const submitted = singleRelation(data?.resume_versions);
  if (error || data?.user_id !== owner || data.application_id !== application_id || data.event_id !== event_id ||
      data.resume_version_id !== version.id || submitted?.user_id !== owner || submitted.id !== version.id || !submitted.resume_text) {
    throw new Error('Submission unavailable');
  }
  const receipt = singleRelation(data.resume_events);
  const verified = receipt && event_id && data.confirmed_file_event === event_id &&
    receipt.id === event_id && receipt.kind === 'employer' &&
    receipt.user_id === owner && receipt.application_id === application_id && receipt.version_id === version.id;
  return { text: submitted.resume_text as string, receipt: verified ? receipt : null };
}

function SubmittedText({ owner, confirmation }: Readonly<{ owner: string; confirmation: Confirmation }>) {
  const { value, error } = useRead(useCallback(() => submittedResume(owner, confirmation), [owner, confirmation]));
  const version = confirmation.resume_versions;
  if (error) return <p role="alert">Unable to load this resume. Reopen details to retry.</p>;
  if (!value) return <p role="status">Loading submitted resume…</p>;
  const { receipt, text } = value;
  return (
    <div className="space-y-2">
      <h4 className="font-semibold">Submitted resume text</h4>
      <div className="max-h-60 overflow-auto whitespace-pre-wrap" tabIndex={0}>{text}</div>
      <Link className="inline-block font-medium text-[#861F41] hover:underline"
        to={opportunityHref('jobgpt', { applicationId: confirmation.application_id }, version.id)}>Use this version in JobGPT →</Link>
      {receipt?.occurred_on && <p>{receipt.occurred_on}</p>}
      {receipt?.file_name && receipt.checksum ? <>
        <OriginalDownload owner={owner} row={receipt} submitted />
        <p className="text-xs text-gray-600">SHA-256 · {receipt.checksum}</p>
      </> : <p>No confirmed original file available. Check submission activity.</p>}
    </div>
  );
}

interface CooldownProps {
  app: TrackedApplication;
  employer: string;
  cooldowns: Cooldown[];
}

//= openspec/changes/add-reapply-page/specs/reapply-page/spec.md#requirement-application-tags
//# The dashboard SHALL tag applications whose employer name matches a current cooldown and report when cooldowns could not be loaded.
//= openspec/changes/add-reapply-page/specs/reapply-page/spec.md#requirement-set-cooldown
//# A rejected application without a current cooldown SHALL link to the Reapply page with its employer filled in, opening an existing record for editing.
function EmployerCooldown({ app, employer, cooldowns }: Readonly<CooldownProps>) {
  if (!employer) return null;
  const record = findCooldown(cooldowns, employer);
  const tag = record && cooldownTag(record);
  if (tag) return (
    <Link to="/reapply" state={{ employer }} aria-label={`${tag}: view cooldown for ${employer}`}
      className="mt-1 inline-flex min-h-8 items-center gap-1.5 rounded-full bg-yellow-100 px-3 py-1 text-xs font-semibold text-yellow-800 hover:underline">
      <CalendarClock aria-hidden="true" className="size-3.5 shrink-0" />{tag}
    </Link>
  );
  if (app.status !== 'rejected') return null;
  return (
    <Link to="/reapply" state={{ employer }} aria-label={`Set cooldown for ${employer} after ${app.job_title}`}
      className="inline-block py-2 text-sm font-medium text-[#861F41] hover:underline">Set cooldown</Link>
  );
}

interface RowProps {
  app: TrackedApplication;
  tone: string;
  cooldowns: Cooldown[];
  edit: () => void;
  restore?: () => void;
  restoring: number | null;
  expanded: boolean;
  onToggle: () => void;
}

//= openspec/changes/align-application-dashboard/specs/align-application-dashboard/spec.md#requirement-application-details
//# The dashboard SHALL use a focus-retaining native disclosure button for each application and label draft resume, submitted resume and job description separately.
export function ApplicationRow({ children, ...props }: Readonly<RowProps & { children: ReactNode }>) {
  const detailsId = useId();
  return (
    <li className="grid grid-cols-1 items-center gap-x-3 gap-y-2 p-4 md:grid-cols-[minmax(0,1fr)_8rem_10rem] md:px-6 lg:grid-cols-[minmax(0,1fr)_8rem_10rem_auto]">
      <ApplicationSummary {...props} detailsId={detailsId} />
      <div id={detailsId} hidden={!props.expanded} className="col-span-full min-w-0">
        {props.expanded && children}
      </div>
    </li>
  );
}

//= openspec/changes/align-application-dashboard/specs/align-application-dashboard/spec.md#requirement-employer-logos
//# The dashboard SHALL use the employer website or name for the logo and show employer initials if the image is unavailable.
function ApplicationSummary({ app, tone, edit, restore, restoring, cooldowns, expanded, onToggle, detailsId }:
  Readonly<RowProps & { detailsId: string }>) {
  const company = website(app.company_link);
  const employer = applicationEmployer(app);
  const name = employer || 'Company';
  return (
    <>
      <div className="flex min-w-0 items-start gap-3">
        <CompanyLogo companyName={employer} companyLink={app.company_link} className="shrink-0" />
        <div className="min-w-0 wrap-anywhere">
          <p className="font-semibold text-gray-900">
            {company ? <a href={company.href} target="_blank" rel="noopener noreferrer" className="hover:underline">{name}</a> : name}
          </p>
          <p className="text-sm text-gray-600">
            {app.job_title}
          </p>
          <EmployerCooldown app={app} employer={employer} cooldowns={cooldowns} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 md:contents">
        <span className={`w-fit rounded-full px-3 py-1 text-xs font-semibold ${tone}`}>{getStatusStyle(app.status).label}</span>
        <p className="text-sm text-gray-600"><span className="sr-only">Applied </span>{displayDate(app.date_applied)}</p>
      </div>
      <div className="col-span-full -mx-2 flex flex-wrap items-center text-sm font-medium text-[#861F41] lg:col-auto lg:mx-0 lg:text-base">
        {restore && (
          <button type="button" onClick={restore} disabled={restoring !== null}
            aria-label={`Restore ${app.job_title} at ${name}`}
            className="min-h-11 px-2 font-semibold hover:underline disabled:opacity-50">
            {restoring === app.id ? 'Restoring…' : 'Restore'}
          </button>
        )}
        <button type="button" onClick={edit} aria-label={`Edit ${app.job_title} at ${name}`}
          className="min-h-11 px-2 hover:underline">Edit</button>
        <button type="button" aria-expanded={expanded} aria-controls={detailsId}
          aria-label={`Details for ${app.job_title} at ${name}`}
          onClick={event => { event.currentTarget.focus({ preventScroll: true }); onToggle(); }}
          className="inline-flex min-h-11 items-center gap-1 px-2 hover:underline focus-visible:outline-2 focus-visible:outline-[#861F41]">
          Details <ChevronDown aria-hidden="true" className={expanded ? 'size-4 rotate-180' : 'size-4'} />
        </button>
      </div>
    </>
  );
}

//= openspec/changes/add-referral-manager/specs/referral-manager/spec.md#requirement-entry-points
//# Company and application actions SHALL open the referral manager with employer context.
//= openspec/changes/connect-resume-opportunities/specs/resume-opportunities/spec.md#requirement-dashboard-jobgpt
//# Each dashboard application SHALL open JobGPT by application ID without requiring a saved resume or job description.
function JobActions({ app, resumeUnavailable, hasDescription }: Readonly<{
  app: TrackedApplication; resumeUnavailable: boolean; hasDescription: boolean;
}>) {
  const job = website(app.job_link);
  const employer = applicationEmployer(app);
  const name = employer || 'Company';
  const preparing = ['interview', 'oa', 'vo'].includes(app.status);
  const guide = preparing && companies.find(item => item.name.toLowerCase() === employer.toLowerCase());
  return (
    <div className="-mx-2 flex flex-wrap items-center font-medium text-[#861F41] [&>a]:min-w-0 [&>a]:px-2 [&>a]:py-2 [&>a]:min-h-11 [&>a]:content-center [&>a:hover]:underline">
      <Link to={resumeUnavailable ? '/resumegpt' : opportunityHref('resumegpt', { applicationId: app.id })}
        aria-label={`ResumeGPT for ${app.job_title} at ${name}`}>ResumeGPT</Link>
      <Link to={opportunityHref('jobgpt', { applicationId: app.id })}
        aria-label={`JobGPT for ${app.job_title} at ${name}`}>JobGPT</Link>
      <Link to="/referrals" state={{ employer, applicationId: app.id }}
        aria-label={`Referral for ${app.job_title} at ${name}`}>Referral</Link>
      {preparing && <Link to={`/interview/roadmap?track=${practiceTrack(app.job_title)}`}>Practice</Link>}
      {guide && <Link to={`/interview/company/${guide.slug}`}>{guide.name} practice guide</Link>}
      {job && <a href={job.href} target="_blank" rel="noopener noreferrer" className="hover:underline">Job posting</a>}
      {preparing ? <Link className="hover:underline" to={opportunityHref('jobgpt', { applicationId: app.id }) + '&prepare=1'}>Prepare from submitted resume</Link>
        : <Link className="hover:underline" to={opportunityHref('resumegpt', { applicationId: app.id })}>{hasDescription ? 'Review match' : 'Review job description'}</Link>}
    </div>
  );
}

function useDescription(app: TrackedApplication) {
  return useRead(useCallback(async () => {
    if (!app.resume_opportunities) return '';
    const { data, error } = await supabase.from('resume_opportunities').select('user_id,application_id,description')
      .eq('user_id', app.user_id).eq('application_id', app.id).single();
    if (error || data?.user_id !== app.user_id || data.application_id !== app.id) throw new Error('Description unavailable');
    return data.description as string;
  }, [app.user_id, app.id, app.resume_opportunities]));
}

function Description({ value, error }: Readonly<{ value?: string; error: string }>) {
  if (error) return <p role="alert">Description unavailable. Reopen details to retry.</p>;
  if (value === undefined) return <>Loading description…</>;
  if (!value) return <>Check workspace</>;
  return <details><summary className="cursor-pointer">Saved description</summary><p className="whitespace-pre-wrap">{value}</p></details>;
}

//= openspec/changes/align-application-dashboard/specs/align-application-dashboard/spec.md#requirement-private-submission-reads
//# The dashboard SHALL load resume text and activity only for the expanded application of the verified owner and discard stale results and failures when the selection, submission or account changes.
function ApplicationDetails({ app, resumeUnavailable }: Readonly<{ app: TrackedApplication; resumeUnavailable: boolean }>) {
  const draft = app.application_resume_versions?.resume_versions;
  const confirmation = app.resume_confirmations;
  const [attempt, setAttempt] = useState(0);
  const description = useDescription(app);
  return (
    <ApplicationDetailLayout app={app} resumeUnavailable={resumeUnavailable} description={description}>
      {confirmation && <SubmittedText owner={app.user_id} confirmation={confirmation} />}
      <h4 className="font-semibold">Submission activity</h4>
      {confirmation === undefined && <p role="status">Checking submission…</p>}
      {confirmation !== undefined && <Timeline key={attempt} owner={app.user_id} application={app.id}
        linkedId={draft?.id} onRetry={() => setAttempt(attempt + 1)} />}
    </ApplicationDetailLayout>
  );
}

export function ApplicationDetailLayout({ app, resumeUnavailable, description, children }: Readonly<{
  app: TrackedApplication; resumeUnavailable: boolean; description: { value?: string; error: string }; children: ReactNode;
}>) {
  const draft = app.application_resume_versions?.resume_versions;
  const confirmation = app.resume_confirmations;
  const submitted = resumeUnavailable ? 'Unavailable' : confirmation?.resume_versions.name ?? 'Unconfirmed';
  return (
    <div className="space-y-4 border-t border-gray-200 py-4 text-sm text-gray-800 wrap-anywhere">
      <dl className="grid gap-3 md:grid-cols-3">
        <div><dt className="font-semibold">Draft resume</dt><dd>{draft?.name || 'Unlinked'}</dd></div>
        <div><dt className="font-semibold">Submitted resume</dt><dd>{confirmation === undefined ? 'Checking…' : submitted}</dd></div>
        <div><dt className="font-semibold">Job description</dt><dd><Description {...description} /></dd></div>
      </dl>
      <JobActions app={app} resumeUnavailable={resumeUnavailable} hasDescription={Boolean(description.value)} />
      {children}
    </div>
  );
}
