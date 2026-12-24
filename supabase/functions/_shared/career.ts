export const categories = ['Employment', 'Projects', 'Skills', 'Education', 'Credentials'] as const;
export interface Achievement {
  id: string;
  category: (typeof categories)[number];
  organization: string;
  source: string;
  wording: string;
  skills: string[];
  impact?: string;
}
export interface RoleProfile {
  id: string;
  name: string;
  entries: string[];
}
export interface Library {
  schema: 1;
  entries: Achievement[];
  profiles: RoleProfile[];
}
export const emptyLibrary: Library = { schema: 1, entries: [], profiles: [] };

function required(value: unknown, limit = 20000): asserts value is string {
  if (typeof value !== 'string' || !value.trim() || value.length > limit)
    throw new Error('Check the required text and length.');
}
function unique(ids: string[]) {
  for (const id of ids) required(id, 120);
  if (new Set(ids).size !== ids.length) throw new Error('Duplicate identifier or achievement.');
}

function validateEntry(item: Achievement) {
  required(item.source);
  required(item.wording);
  required(item.organization, 300);
  if (!categories.includes(item.category) || !Array.isArray(item.skills)) throw new Error('Check category and skills.');
  for (const skill of item.skills) required(skill, 120);
  if (item.impact !== undefined) required(item.impact, 500);
  const { id, category, organization, source, wording, skills, impact } = item;
  return { id, category, organization, source, wording, skills, impact };
}

//= openspec/changes/connect-career-workflows/specs/career-workflows/spec.md#requirement-career-library
//# Candidates SHALL review imports, maintain approved achievements and assemble ordered role profiles without changing frozen versions.
export function reviewLibrary(value: unknown): Library {
  const lib = value as Library;
  if (lib?.schema !== 1 || !Array.isArray(lib.entries) || !Array.isArray(lib.profiles)) {
    throw new Error('Choose a career library with schema version 1.');
  }
  const entries = lib.entries.map(validateEntry);
  const ids = entries.map((item) => item.id);
  unique(ids);
  const profiles = lib.profiles.map(({ id, name, entries: chosen }) => {
    required(name, 120);
    if (!Array.isArray(chosen) || !chosen.length || chosen.some((key) => !ids.includes(key)))
      throw new Error('Select existing achievements.');
    unique(chosen);
    return { id, name, entries: chosen };
  });
  unique(profiles.map((p) => p.id));
  return { schema: 1, entries, profiles };
}

export function mergeLibrary(base: Library, incoming: Library): Library {
  const entries = [...base.entries];
  const profiles = [...base.profiles];
  const aliases = new Map<string, string>();
  const norm = (v: string) => v.trim().replace(/\s+/g, ' ').toLowerCase();
  for (const entry of incoming.entries) {
    const existing = entries.find(
      (e) => norm(e.source) === norm(entry.source) && norm(e.organization) === norm(entry.organization),
    );
    if (existing) aliases.set(entry.id, existing.id);
    else entries.push(entry);
  }
  for (const profile of incoming.profiles) {
    const next = { ...profile, entries: profile.entries.map((id) => aliases.get(id) ?? id) };
    if (!profiles.some((p) => p.name === next.name && JSON.stringify(p.entries) === JSON.stringify(next.entries)))
      profiles.push(next);
  }
  return reviewLibrary({ schema: 1, entries, profiles });
}

export function assemble(lib: Library, profile: RoleProfile) {
  const lines: string[] = [];
  let heading = '';
  for (const id of profile.entries) {
    const item = lib.entries.find((entry) => entry.id === id);
    if (!item) throw new Error('Unknown achievement.');
    const title = item.category + ' · ' + item.organization;
    if (heading !== title) lines.push('\n' + title);
    heading = title;
    lines.push('• ' + item.wording + (item.impact ? ' — ' + item.impact : ''));
  }
  const text = lines.join('\n').trim();
  required(text);
  return text;
}

export function verifyText(source: string, extracted: string) {
  const compact = (s: string) => s.normalize('NFC').replace(/\s/g, '');
  const problems: string[] = [];
  if (!source.trim() || compact(source) !== compact(extracted)) problems.push('Missing or changed text.');
  const contacts = source
    .split(/\s+/)
    .filter((token) => token.includes('@') || token.includes('://') || /^\+?\d[\d()-]{6,}$/.test(token));
  if (contacts.some((token) => !extracted.includes(token)))
    problems.push('A contact or link is unreadable or wraps across lines.');
  return problems;
}
