import type { ApplicationStatus } from '../types/supabase';
import { STATUS_STYLES } from '../lib/applicationStatus';

export const stages = Object.fromEntries(
  Object.entries(STATUS_STYLES).map(([value, { label }]) => [value, label]),
) as Record<ApplicationStatus, string>;

export function today(date = new Date()) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

export function website(value?: string | null) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url;
  } catch {
    // Older imported records can contain plain company names instead of links.
  }
  return undefined;
}

export function displayDate(value: string) {
  const day = value?.slice(0, 10);
  const date = new Date(day);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return date.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
}
