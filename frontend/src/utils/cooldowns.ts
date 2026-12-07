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
