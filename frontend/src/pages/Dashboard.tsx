import { VerifiedOwner } from '../components/auth/verifiedOwner';
import { Outcomes, Timeline } from '../career/History';
import { Panel, download } from '../career/ui';
import { original, type HistoryRow } from '../career/events';
import { useContext, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Archive, CalendarClock, Plus, Search, BarChart3, ChevronLeft, ChevronRight, RefreshCw, AlertCircle } from 'lucide-react';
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
import { readVersion, opportunityHref } from '../services/resumeOpportunity';

type Receipt = Pick<HistoryRow, 'id' | 'file_name' | 'checksum' | 'occurred_on'>;
type Confirmation = { application_id: number; event?: Receipt | null; resume_versions: { id: string; name: string } | null };
type TrackedApplication = Application & { resume_opportunities?: { description: string } | null; application_resume_versions?: { resume_versions: { id: string; name: string } } | null; resume_confirmations?: Confirmation };

const ITEMS_PER_PAGE = 10;

async function loadApplications(archived: boolean, owner?: string) {
  try {
    const read = <Columns extends string,>(columns: Columns) => {
      const query = supabase.from('applications').select(columns).eq('is_archived', archived);
      if (owner) query.eq('user_id', owner);
      return query.order('date_applied', { ascending: false });
    };
    const response = await read('*,resume_opportunities(description),application_resume_versions(resume_versions(id,name))');
    if (!response.error) return response;
    return await read('*');
  } catch (error) {
    return { data: null, error };
  }
}

// Resume metadata is optional. A missing relationship or slow response must
// never block the tracker, including during a database rollout.
async function loadConfirmations(userId: string): Promise<Confirmation[] | null> {
  try {
    const { data, error } = await supabase.from('resume_confirmations')
      .select('application_id,resume_versions(id,name),resume_events(id,file_name,checksum,occurred_on)').eq('user_id', userId);
    if (error || !data) return null;
    return data.map(({ application_id, resume_versions, resume_events }) => ({
      event: Array.isArray(resume_events) ? resume_events[0] : resume_events,
      application_id,
      resume_versions: Array.isArray(resume_versions) ? resume_versions[0] ?? null : resume_versions,
    }));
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
  return <ApplicationList key={archived ? 'archive' : 'current'} archived={archived} />;
}

function ApplicationList({ archived }: Readonly<{ archived: boolean }>) {
  const account = useContext(VerifiedOwner)?.id;
  const [reading, setReading] = useState(true);
  const [restoring, setRestoring] = useState<number | null>(null);
  const [restoreMessage, setRestoreMessage] = useState('');
  const [applications, setApplications] = useState<TrackedApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [resumeUnavailable, setResumeUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [showStats, setShowStats] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const { cooldowns, unavailable: cooldownsUnavailable, refresh: refreshCooldowns } = useCooldowns();

  const location = useLocation();
  const navigate = useNavigate();
  const statusFilter = new URLSearchParams(location.search).get('status') as ApplicationStatus | null;

  // A slower earlier load must not overwrite a newer refresh with an empty state.
  const latestLoad = useRef(0);
  const attachConfirmations = useCallback(async (load: number, owner: string) => {
    const rows = await loadConfirmations(owner);
    if (load !== latestLoad.current) return;
    setResumeUnavailable(rows === null);
    if (!rows?.length) return;
    const byId = new Map(rows.map(row => [row.application_id, row]));
    setApplications(current => current.map(app => ({ ...app, resume_confirmations: byId.get(app.id) })));
  }, []);

  const readApplications = useCallback(() => {
    const load = ++latestLoad.current;
    return loadApplications(archived, account).then(({ data, error }) => {
      if (load !== latestLoad.current) return;
      if (error || !data || (account && data.some(row => row.user_id !== account))) {
        setError('Failed to fetch applications');
        setApplications([]);
      } else {
        setApplications(data);
        setError(null);
        setResumeUnavailable(false);
        const owner = data[0]?.user_id;
        if (owner) void attachConfirmations(load, owner);
      }
      setReading(false);
      setLoading(false);
    });
  }, [account, archived, attachConfirmations]);

  const fetchApplications = useCallback(() => {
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

  const refreshApplications = async () => {
    setSyncing(true);
    try {
      await Promise.all([fetchApplications(), refreshCooldowns()]);
    } finally {
      setSyncing(false);
    }
  };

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

  const calculateStats = () => {
    const statusCounts = applications.reduce(
      (acc, app) => ({
        ...acc,
        [app.status]: (acc[app.status] || 0) + 1,
      }),
      {} as Record<ApplicationStatus, number>
    );

    const totalApplications = applications.length;
    const activeApplications = applications.filter(
      (app) => ['applied', 'in_progress', 'oa', 'vo', 'interview'].includes(app.status)
    ).length;

    return {
      total: totalApplications,
      active: activeApplications,
      applied: statusCounts['applied'] || 0,
      oa: statusCounts['oa'] || 0,
      vo: statusCounts['vo'] || 0,
      offer: (statusCounts.offer || 0) + (statusCounts.accepted || 0),
      rejected: statusCounts['rejected'] || 0
    };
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

  const filteredApplications = applications
    .filter((app) => {
      const matchesSearch =
        app.job_title?.toLowerCase().includes(search.toLowerCase()) ||
        app.company_name?.toLowerCase().includes(search.toLowerCase()) ||
        app.company_link?.toLowerCase().includes(search.toLowerCase());
      const matchesStatus = !statusFilter || app.status === statusFilter;
      return matchesSearch && matchesStatus;
    })
    .sort((a, b) => new Date(b.date_applied).getTime() - new Date(a.date_applied).getTime());

  const totalPages = Math.ceil(filteredApplications.length / ITEMS_PER_PAGE);
  const page = Math.min(currentPage, Math.max(1, totalPages));
  const paginatedApplications = filteredApplications.slice(
    (page - 1) * ITEMS_PER_PAGE,
    page * ITEMS_PER_PAGE
  );

  const stats = calculateStats();


  return (
    <div className="min-h-screen bg-gray-50 py-8 sm:py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <ApplicationHeader archived={archived} restoreMessage={restoreMessage} />
        {!archived && applications[0]?.user_id && <Panel title="Confirmed outcomes by resume"><Outcomes key={applications[0].user_id} owner={applications[0].user_id}/></Panel>}
        <ApplicationNotice key={location.key} />
        {/* Error Alert */}
        {error && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg flex items-start">
            <AlertCircle className="h-5 w-5 text-red-600 mr-3 shrink-0 mt-0.5" />
            <p role="alert" className="text-red-800">{error}</p>
            <button type="button" className="ml-3 underline text-red-800" onClick={() => void fetchApplications()}>Retry</button>
          </div>
        )}

        {!archived && <SimplifyImport onImported={() => {
          setCurrentPage(1);
          void fetchApplications();
        }} />}

        {/* Stats Section */}
        {!archived && showStats && applications.length > 0 && (
          <div className="mb-8">
            <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              <StatCard label="Total" value={stats.total} color="gray" />
              <StatCard label="Active" value={stats.active} color="blue" />
              <StatCard label="Applied" value={stats.applied} color="purple" />
              <StatCard label="OA" value={stats.oa} color="indigo" />
              <StatCard label="VO" value={stats.vo} color="yellow" />
              <StatCard label="Offers received" value={stats.offer} color="green" />
              <StatCard label="Rejected" value={stats.rejected} color="red" />
            </div>
          </div>
        )}

        {/* Toolbar */}
        <div className="mb-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="w-full sm:flex-1">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gray-400" />
              <input
                type="text"
                aria-label="Search by job title or company"
                placeholder="Search by job title or company..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#861F41] focus:border-[#861F41]"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-3 w-full sm:w-auto">
            <button className="text-sm text-[#861F41] font-semibold" onClick={() => navigate('/saved-jobs')}>
              Saved jobs
            </button>
            <Link to="/reapply" className="inline-flex items-center text-sm text-[#861F41] font-semibold">Reapply</Link>
            {!archived && <button
              onClick={() => setShowStats(!showStats)}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
              aria-label="Toggle statistics" aria-expanded={showStats}
            >
              <BarChart3 className="h-5 w-5" />
              <span className="hidden sm:inline">Stats</span>
            </button>}

            <button
              onClick={refreshApplications}
              disabled={syncing}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 bg-gray-100 text-gray-700 rounded-md hover:bg-gray-200 disabled:opacity-50 transition-colors"
              title="Reload applications from the database"
            >
              <RefreshCw className="h-5 w-5" />
              <span className="text-sm font-medium">{syncing ? 'Refreshing…' : 'Refresh'}</span>
            </button>


          </div>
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
                <ApplicationRow key={app.id} app={app} tone={getStatusStyle(app.status).className} resumeUnavailable={resumeUnavailable} cooldowns={cooldowns}
                  restore={archived ? () => void restore(app) : undefined} restoring={restoring}
                  edit={() => navigate(`/edit/${app.id}`)} />
              ))}
            </ul>
          ) : (
            <EmptyApplications reading={reading} archived={archived} search={search}
              statusFilter={statusFilter} clearSearch={() => setSearch('')} />
          )}
        </div>}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="mt-6 flex flex-wrap justify-between items-center">
            <button
              onClick={() => setCurrentPage(Math.max(1, page - 1))}
              disabled={page === 1}
              className="flex items-center gap-1 px-4 py-2 text-gray-700 disabled:text-gray-400 disabled:cursor-not-allowed hover:bg-gray-100 rounded-md transition-colors"
            >
              <ChevronLeft className="h-5 w-5" />
              <span>Previous</span>
            </button>

            <span className="text-sm text-gray-600">
              Page <span className="font-semibold">{page}</span> of <span className="font-semibold">{totalPages}</span>
            </span>

            <button
              onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="flex items-center gap-1 px-4 py-2 text-gray-700 disabled:text-gray-400 disabled:cursor-not-allowed hover:bg-gray-100 rounded-md transition-colors"
            >
              <span>Next</span>
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function ApplicationHeader({ archived, restoreMessage }: Readonly<{ archived: boolean; restoreMessage: string }>) {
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
        {!archived && <button type="button" onClick={() => navigate('/add-application')}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#861F41] px-4 font-medium text-white hover:bg-[#621531]">
          <Plus aria-hidden="true" className="size-4" /><span>Add<span className="hidden sm:inline"> application</span></span>
        </button>}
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
function EmptyApplications({ reading, archived, search, statusFilter, clearSearch }: Readonly<{
  reading: boolean;
  archived: boolean;
  search: string;
  statusFilter: ApplicationStatus | null;
  clearSearch: () => void;
}>) {
  const navigate = useNavigate();
  const identity = useContext(VerifiedOwner);
  if (reading) return <OwlfferLoader mood="waiting" message="Loading applications…" />;
  if (search || statusFilter) {
    return (
      <div className="p-12 text-center">
        <p className="text-gray-600 mb-4">
          {search ? `No matches for “${search}”` : 'No applications match this filter'}
        </p>
        <button
          onClick={() => {
            clearSearch();
            if (statusFilter) navigate(archived ? '/dashboard?view=archive' : '/dashboard');
          }}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#861F41] text-white rounded-md hover:bg-[#621531] transition-colors font-medium"
        >
          Clear {search ? 'search' : 'filter'}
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
function SubmissionFile({ owner, receipt }: Readonly<{ owner: string; receipt?: Receipt | null }>) {
  const [failed, setFailed] = useState(false);
  const filename = receipt?.file_name;
  async function retrieve() {
    if (!receipt || !filename) return;
    setFailed(false);
    try {
      download(await original(owner, receipt), filename);
    } catch {
      setFailed(true);
    }
  }
  return (
    <div className="my-2 text-xs text-gray-600">
      {receipt?.occurred_on && <p>{receipt.occurred_on}</p>}
      {filename && receipt?.checksum ? <>
        <button type="button" className="font-medium underline" onClick={retrieve}>Download original · {filename}</button>
        <p>SHA-256 · {receipt.checksum}</p>
        {failed && <p role="alert">Unable to verify or download original. Retry.</p>}
      </> : 'Text only · No confirmed original file'}
    </div>
  );
}

function SubmittedText({ app }: Readonly<{ app: TrackedApplication }>) {
  const version = app.resume_confirmations?.resume_versions;
  const [text, setText] = useState('');
  const [failed, setFailed] = useState(false);
  if (!version) return null;
  return (
    <details className="col-span-full rounded-md bg-gray-50 px-3 py-2 text-sm wrap-anywhere" onToggle={event => {
      if (!event.currentTarget.open || text) return;
      setFailed(false);
      void readVersion(app.user_id, version.id).then(row => setText(row.resume_text)).catch(() => setFailed(true));
    }}>
      <summary className="cursor-pointer font-medium">Submitted resume · {version.name}</summary>
      <SubmissionFile owner={app.user_id} receipt={app.resume_confirmations?.event} />
      <Link className="mb-3 inline-block font-medium text-[#861F41] hover:underline"
        to={opportunityHref('jobgpt', { applicationId: app.id }, version.id)}>Use this version in JobGPT →</Link>
      {failed ? <p role="alert">Unable to load this resume. Reopen to retry.</p> :
        <div className="max-h-80 overflow-auto whitespace-pre-wrap">{text || 'Loading text…'}</div>}
    </details>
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
  resumeUnavailable: boolean;
  cooldowns: Cooldown[];
  edit: () => void;
  restore?: () => void;
  restoring: number | null;
}

//= openspec/changes/align-application-dashboard/specs/align-application-dashboard/spec.md#requirement-employer-logos
//# The dashboard SHALL use the employer website or name for the logo and show employer initials if the image is unavailable.
//= openspec/changes/add-referral-manager/specs/referral-manager/spec.md#requirement-entry-points
//# Company and application actions SHALL open the referral manager with employer context.
//= openspec/changes/connect-resume-opportunities/specs/resume-opportunities/spec.md#requirement-dashboard-jobgpt
//# Each dashboard application SHALL open JobGPT by application ID without requiring a saved resume or job description.
function ApplicationRow({ app, tone, edit, restore, restoring, resumeUnavailable, cooldowns }: Readonly<RowProps>) {
  const company = website(app.company_link);
  const job = website(app.job_link);
  const employer = applicationEmployer(app);
  const name = employer || 'Company';
  const preparing = ['interview', 'oa', 'vo'].includes(app.status);
  const guide = preparing && companies.find(item => item.name.toLowerCase() === employer.toLowerCase());
  return (
    <li className="grid grid-cols-1 items-center gap-x-3 gap-y-2 p-4 md:grid-cols-[minmax(0,1fr)_8rem_10rem] md:px-6 lg:grid-cols-[minmax(0,1fr)_8rem_10rem_auto]">
      <div className="flex min-w-0 items-start gap-3">
        <CompanyLogo companyName={employer} companyLink={app.company_link} className="shrink-0" />
        <div className="min-w-0 wrap-anywhere">
          <p className="font-semibold text-gray-900">
            {company ? <a href={company.href} target="_blank" rel="noopener noreferrer" className="hover:underline">{name}</a> : name}
          </p>
          <p className="text-sm text-gray-600">
            {job ? <a href={job.href} target="_blank" rel="noopener noreferrer" className="hover:underline">{app.job_title}</a> : app.job_title}
          </p>
          {guide && (
            <Link to={`/interview/company/${guide.slug}`} className="inline-block py-2 text-sm font-medium text-[#861F41] hover:underline">
              {guide.name} practice guide
            </Link>
          )}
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
        <Link to={resumeUnavailable ? '/resumegpt' : opportunityHref('resumegpt', { applicationId: app.id })}
          aria-label={`ResumeGPT for ${app.job_title} at ${name}`}
          className="inline-flex min-h-11 items-center px-2 hover:underline">ResumeGPT</Link>
        <Link to={opportunityHref('jobgpt', { applicationId: app.id })}
          aria-label={`JobGPT for ${app.job_title} at ${name}`}
          className="inline-flex min-h-11 items-center px-2 hover:underline">JobGPT</Link>
        <Link to="/referrals" state={{ employer, applicationId: app.id }}
          aria-label={`Referral for ${app.job_title} at ${name}`}
          className="inline-flex min-h-11 items-center px-2 hover:underline">
          Referral
        </Link>
        {preparing && (
          <Link to={`/interview/roadmap?track=${practiceTrack(app.job_title)}`}
            className="inline-flex min-h-11 items-center px-2 hover:underline">
            Practice
          </Link>
        )}
      </div>
      <div className="col-span-full space-y-2 text-sm text-gray-700">
        <p>Draft · {app.application_resume_versions?.resume_versions?.name ?? 'Unlinked'} · Submitted · {app.resume_confirmations?.resume_versions?.name ?? 'Unconfirmed'} · Description · {app.resume_opportunities?.description ? 'Saved' : 'Check workspace'}</p>
        {preparing ? <Link className="font-semibold underline" to={opportunityHref('jobgpt',{ applicationId: app.id }) + '&prepare=1'}>Prepare from submitted resume</Link>
          : <Link className="font-semibold underline" to={opportunityHref('resumegpt',{applicationId:app.id})}>{app.resume_opportunities?.description ? 'Review match' : 'Review job description'}</Link>}
        <Panel title="Submission activity">
          <Timeline key={[app.user_id, app.id, app.application_resume_versions?.resume_versions?.id].join('-')}
            owner={app.user_id} application={app.id} linkedId={app.application_resume_versions?.resume_versions?.id} />
        </Panel>
      </div>
      <SubmittedText key={app.resume_confirmations?.resume_versions?.id} app={app} />
    </li>
  );
}

interface StatCardProps {
  label: string;
  value: number;
  color: 'gray' | 'blue' | 'purple' | 'indigo' | 'yellow' | 'green' | 'red';
}

function StatCard({ label, value, color }: Readonly<StatCardProps>) {
  const colorClasses = {
    gray: 'bg-gray-50 border-gray-200',
    blue: 'bg-blue-50 border-blue-200',
    purple: 'bg-purple-50 border-purple-200',
    indigo: 'bg-indigo-50 border-indigo-200',
    yellow: 'bg-yellow-50 border-yellow-200',
    green: 'bg-green-50 border-green-200',
    red: 'bg-red-50 border-red-200',
  };

  const textClasses = {
    gray: 'text-gray-700',
    blue: 'text-blue-700',
    purple: 'text-purple-700',
    indigo: 'text-indigo-700',
    yellow: 'text-yellow-700',
    green: 'text-green-700',
    red: 'text-red-700',
  };

  return (
    <div className={`${colorClasses[color]} border rounded-lg p-2 sm:p-4`}>
      <p className="text-xs font-medium text-gray-600 uppercase tracking-wide mb-1">{label}</p>
      <p className={`${textClasses[color]} text-2xl font-bold`}>{value}</p>
    </div>
  );
}
