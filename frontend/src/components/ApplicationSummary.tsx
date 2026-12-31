import { ChevronDown } from 'lucide-react';
import { getStatusStyle } from '../lib/applicationStatus';
import type { Application } from '../types/supabase';
import { displayDate, website } from '../utils/applicationTracker';
import { cooldownTag, findCooldown, type Cooldown } from '../utils/cooldowns';
import { applicationEmployer } from '../utils/companyLogo';
import { ApplicationNextStep } from './ApplicationNextStep';
import { CompanyLogo } from './CompanyLogo';

interface SummaryProps {
  app: Pick<Application, 'id' | 'company_name' | 'company_link' | 'job_title' | 'status' | 'date_applied'> & {
    resume_opportunities?: { application_id: number } | null;
    resume_confirmations?: { resume_versions?: { name: string } | null } | null;
  };
  tone: string;
  resumeUnavailable?: boolean;
  cooldowns: Cooldown[];
  expanded: boolean;
  detailsId: string;
  onToggle: () => void;
  edit: () => void;
  restore?: () => void;
  restoring: number | null;
}

const GRID = 'items-center gap-x-3 px-3 lg:px-4';
const FOCUS = 'focus-visible:outline-2 focus-visible:outline-[#861F41]';
const ACTION = `min-h-11 min-w-11 font-medium text-[#861F41] hover:underline ${FOCUS}`;

function columns(archived: boolean) {
  return archived
    ? 'lg:grid-cols-[minmax(0,1.8fr)_5.5rem_7rem_minmax(0,1fr)_13.5rem_8rem]'
    : 'lg:grid-cols-[minmax(0,1.8fr)_5.5rem_7rem_minmax(0,1fr)_13.5rem_2.75rem]';
}

export function ApplicationSummaryHeading({ archived = false }: Readonly<{ archived?: boolean }>) {
  return (
    <div aria-hidden="true"
      className={`hidden border-b border-gray-200 py-2 text-xs font-medium text-gray-600 lg:grid ${GRID} ${columns(archived)}`}>
      <span className="pl-20">Company and role</span>
      <span>Status</span>
      <span>Applied</span>
      <span>Submitted resume</span>
      <span>Next step</span>
    </div>
  );
}

//= openspec/changes/align-application-dashboard/specs/align-application-dashboard/spec.md#requirement-employer-logos
//# The dashboard SHALL use the employer website or name for the logo and show employer initials if the image is unavailable.
//= openspec/changes/align-application-dashboard/specs/align-application-dashboard/spec.md#requirement-compact-application-summaries
//# Each compact summary SHALL show company, role, plain status text with muted Rejected, applied date, submitted resume reference and independent Edit and disclosure controls.
export function ApplicationSummary({
  app, tone, resumeUnavailable, cooldowns, edit, restore, restoring, expanded, onToggle, detailsId,
}: Readonly<SummaryProps>) {
  const company = website(app.company_link);
  const employer = applicationEmployer(app);
  const name = employer || 'Company';
  const role = app.job_title?.trim() || 'Role unavailable';
  const record = findCooldown(cooldowns, employer);
  const color = app.status === 'rejected' ? 'text-gray-600' : tone.split(' ').find(token => token.startsWith('text-'));
  const versionName = app.resume_confirmations?.resume_versions?.name;
  let resume = versionName?.trim() || 'Unavailable';
  if (app.resume_confirmations === undefined) resume = 'Checking…';
  if (app.resume_confirmations === null && !resumeUnavailable) resume = 'Unconfirmed';

  return (
    <div className={`grid grid-cols-[minmax(0,1fr)_auto] py-2 text-sm text-gray-600 wrap-anywhere md:grid-cols-[minmax(0,1fr)_13.5rem_8rem] lg:py-1 ${GRID} ${columns(Boolean(restore))}`}>
      <div className="relative col-span-full flex min-h-11 min-w-0 items-center gap-3 pr-7 md:col-auto md:pr-0 md:pl-7">
        <button type="button" aria-controls={detailsId} aria-expanded={expanded}
          aria-label={`Details for ${role} at ${name}`}
          onClick={event => { event.currentTarget.focus({ preventScroll: true }); onToggle(); }}
          className={`absolute inset-0 flex cursor-pointer items-center justify-end md:justify-start ${FOCUS}`}>
          <ChevronDown aria-hidden="true" className={expanded ? 'size-4 rotate-180' : 'size-4'} />
        </button>
        <CompanyLogo companyName={employer} companyLink={app.company_link} className="shrink-0" />
        <div className="min-w-0 grow">
          <p title={name} className="font-semibold text-gray-900 lg:truncate">
            {company ? <a className={`relative hover:underline focus-visible:-outline-offset-2 ${FOCUS}`} href={company.href} target="_blank" rel="noopener noreferrer">{name}</a> : name}
          </p>
          <p title={role} className="lg:truncate">{role}</p>
        </div>
      </div>
      <span className={`mt-1 font-medium md:mt-0 ${color}`}>{getStatusStyle(app.status).label}</span>
      <span className="mt-1 text-right tabular-nums md:mt-0 lg:text-left">
        <span className="sr-only">Applied </span>{displayDate(app.date_applied)}
      </span>
      <span title={resume} className="col-span-full md:col-auto md:pl-20 lg:pl-0 lg:truncate">
        <span className="lg:sr-only">Submitted resume · </span>{resume}
      </span>
      <div className={restore ? 'col-span-full md:col-auto' : ''}>
        {!expanded && <ApplicationNextStep id={app.id} status={app.status} employer={employer} role={role}
          cooldown={record && cooldownTag(record)} hasOpportunity={app.resume_opportunities?.application_id === app.id} />}
      </div>
      <div className={`flex items-center justify-end gap-2 ${restore ? 'col-span-full md:col-auto' : ''}`}>
        {restore && (
          <button type="button" className={`${ACTION} disabled:text-gray-600`} onClick={restore}
            aria-label={`Restore ${role} at ${name}`} disabled={restoring != null}>
            {restoring === app.id ? 'Restoring…' : 'Restore'}
          </button>
        )}
        <button type="button" className={ACTION} onClick={edit} aria-label={`Edit ${role} at ${name}`}>Edit</button>
      </div>
    </div>
  );
}
