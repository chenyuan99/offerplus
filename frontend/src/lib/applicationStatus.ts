import type { ApplicationStatus } from '../types/supabase';

export interface StatusStyle {
  label: string;
  /** Badge colors. Every class here has a dark override in src/styles/theme.css. */
  className: string;
}

const GRAY = 'bg-gray-100 text-gray-800';
const BLUE = 'bg-blue-100 text-blue-800';
const YELLOW = 'bg-yellow-100 text-yellow-800';
const GREEN = 'bg-green-100 text-green-800';
const RED = 'bg-red-100 text-red-800';

/** The single status map for badges. Keep it in sync with "Status badges" in frontend/DESIGN.md. */
export const STATUS_STYLES: Record<ApplicationStatus, StatusStyle> = {
  applied: { label: 'Applied', className: GRAY },
  in_progress: { label: 'In progress', className: GRAY },
  interview: { label: 'Interview', className: GRAY },
  oa: { label: 'OA', className: BLUE },
  vo: { label: 'VO', className: YELLOW },
  offer: { label: 'Offer', className: GREEN },
  accepted: { label: 'Accepted', className: GREEN },
  rejected: { label: 'Rejected', className: RED },
};

export const UNKNOWN_STATUS_CLASS = GRAY;

function toStatusKey(status: string): string {
  return status.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

/**
 * Returns the label and colors for a stored status or a display string such as "In Progress".
 * Unrecognized values keep their own text and use gray.
 */
export function getStatusStyle(status: string | null | undefined): StatusStyle {
  const key = toStatusKey(status ?? '');
  if (Object.prototype.hasOwnProperty.call(STATUS_STYLES, key)) return STATUS_STYLES[key as ApplicationStatus];
  return { label: status?.trim() || 'Unknown', className: UNKNOWN_STATUS_CLASS };
}
