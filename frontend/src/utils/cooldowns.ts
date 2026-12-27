import { displayDate } from './applicationTracker';

export type Cooldown = {
  id: number;
  company_name: string;
  starts_on: string;
  eligible_on: string | null;
  reason: string;
  notes: string | null;
  cleared_at: string | null;
};
export const today = () => new Date().toISOString().slice(0, 10);
export function cooldownLabel(row: Cooldown, date = today()) {
  if (row.cleared_at) return "Cleared";
  if (date < row.starts_on)
    return (
      "Scheduled from " +
      row.starts_on +
      (row.eligible_on
        ? " · Eligible " + row.eligible_on
        : " · Expiry unverified")
    );
  if (!row.eligible_on) return "Blocked — expiry unverified";
  return date < row.eligible_on
    ? "Blocked until " + row.eligible_on
    : "Expired";
}

// Matches the database key, so "Acme" and " acme " share one record.
export function findCooldown(rows: Cooldown[], employer: string) {
  const key = employer.trim().toLowerCase();
  return rows.find((row) => row.company_name.trim().toLowerCase() === key);
}

/** Short status for an application row. Cleared and expired records have none. */
export function cooldownTag(row: Cooldown, date = today()) {
  if (row.cleared_at || (row.eligible_on && date >= row.eligible_on)) return undefined;
  if (date < row.starts_on) return "Cooldown starts " + displayDate(row.starts_on);
  return row.eligible_on
    ? "Reapply from " + displayDate(row.eligible_on)
    : "Reapply date unknown";
}
