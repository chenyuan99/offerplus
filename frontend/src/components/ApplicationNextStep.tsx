import { Link } from 'react-router-dom';
import { opportunityHref } from '../utils/opportunityHref';
import type { ApplicationStatus } from '../types/supabase';

interface NextStepProps {
  id: number;
  status: ApplicationStatus;
  employer: string;
  role: string;
  cooldown?: string;
  hasOpportunity: boolean;
}

const LINK = 'inline-flex min-h-11 items-center font-medium text-[#861F41] hover:underline focus-visible:outline-2 focus-visible:outline-[#861F41]';

//= openspec/changes/add-reapply-page/specs/reapply-page/spec.md#requirement-application-tags
//# The dashboard SHALL tag applications whose employer name matches a current cooldown and report when cooldowns could not be loaded.
//= openspec/changes/add-reapply-page/specs/reapply-page/spec.md#requirement-set-cooldown
//# A rejected application without a current cooldown SHALL link to the Reapply page with its employer filled in, opening an existing record for editing.
//= openspec/changes/align-application-dashboard/specs/align-application-dashboard/spec.md#requirement-application-next-step
//# Each summary SHALL show at most one next step for preparation, cooldown or review and none for offers or accepted offers.
export function ApplicationNextStep({
  id, status, employer, role, cooldown, hasOpportunity,
}: Readonly<NextStepProps>) {
  if (status === 'offer' || status === 'accepted') return null;

  if (status === 'interview' || status === 'oa' || status === 'vo') {
    const label = status === 'interview' ? status : status.toUpperCase();
    return (
      <Link className={LINK} to={opportunityHref('jobgpt', { applicationId: id }) + '&prepare=1'}>
        Prepare for {label}
      </Link>
    );
  }

  if (cooldown || status === 'rejected') {
    if (!employer) return null;
    return (
      <Link className={LINK} to="/reapply" state={{ employer }}
        aria-label={cooldown ? `${cooldown}: view cooldown for ${employer}` : `Set cooldown for ${employer} after ${role}`}>
        {cooldown || 'Set cooldown'}
      </Link>
    );
  }

  if (status !== 'applied' && status !== 'in_progress') return null;
  return (
    <Link className={LINK} to={opportunityHref('resumegpt', { applicationId: id })}>
      {hasOpportunity ? 'Review match' : 'Review job description'}
    </Link>
  );
}
