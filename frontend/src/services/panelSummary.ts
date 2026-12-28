// This wire format deliberately has no field for private text or filenames.
export const categories = ['Required', 'Preferred', 'Other'] as const;
export type Qualification = {
  category: (typeof categories)[number];
  matched: number;
  missing: number;
  library: number;
};
export type PanelSummary = {
  selected: string | null;
  label: string;
  linked: string | null;
  linkedName: string | null;
  sentDate: string | null;
  confirmedName: string | null;
  confirmed: string | null;
  confirmedVersion: string | null;
  coverage: number | null;
  groups: Qualification[];
};
export type WorkspaceAction = 'preview' | 'switch' | 'tailor' | 'evidence' | 'history' | 'original';

function name(value: unknown) {
  return typeof value === 'string' && Boolean(value.trim()) && value.length <= 120 && !/[\r\n]/.test(value);
}
function validDate(value: string | null) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && time <= Date.now() && new Date(time).toISOString().slice(0, 10) === value;
}

export function readSummary(input: unknown): PanelSummary | null {
  if (!input || typeof input !== 'object') return null;
  const {
    selected,
    label,
    linked,
    linkedName,
    confirmedName,
    sentDate,
    confirmed,
    confirmedVersion,
    coverage,
    groups,
  } = input as PanelSummary;
  if (
    ![selected, linked, confirmed, confirmedVersion].every(
      (id) =>
        id === null ||
        (typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)),
    ) ||
    !name(label) ||
    (linked ? !name(linkedName) : linkedName !== null) ||
    (confirmedVersion ? !name(confirmedName) : confirmedName !== null) ||
    (confirmed ? !confirmedVersion || !validDate(sentDate) : sentDate !== null) ||
    !(coverage === null || (Number.isFinite(coverage) && coverage >= 0 && coverage <= 100)) ||
    !Array.isArray(groups) ||
    groups.length > 3 ||
    !groups.every(
      (g) =>
        g &&
        categories.includes(g.category) &&
        [g.matched, g.missing, g.library].every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 20000) &&
        g.library <= g.missing,
    )
  )
    return null;
  return {
    selected,
    label,
    linked,
    linkedName,
    confirmedName,
    sentDate,
    confirmed,
    confirmedVersion,
    coverage,
    groups: groups.map(({ category, matched, missing, library }) => ({ category, matched, missing, library })),
  };
}
