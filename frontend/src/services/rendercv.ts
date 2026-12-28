import { isAlias, isMap, isScalar, isSeq, parseDocument, visit } from 'yaml';
import { supabase } from '../lib/supabase';

const MAX_BYTES = 65536;
const SIZE = 'Choose a UTF-8 YAML file up to 64 KiB.';
const UNSAFE = 'Use one simple YAML document without aliases, tags, embedded code or images.';
const OFFLINE = 'RenderCV is unavailable. Retry later or ask your administrator to configure rendering.';
const errors = new Map([
  ['limit', 'Reduce the document size, nesting or number of entries.'],
  ['unsafe', UNSAFE],
  ['assets', 'Use a built-in theme and remove cv.photo and any design or locale file references in settings.render_command.'],
  ['schema', 'RenderCV 2.8 could not render this file. Check entry types, dates, links and design options.'],
  ['session', 'Sign in again to use RenderCV.'],
]);

export async function readYaml(file: File) {
  if (!/\.ya?ml$/i.test(file.name) || !file.size || file.size > MAX_BYTES) throw new Error(SIZE);
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer());
  } catch {
    throw new Error(SIZE);
  }
}

type Field = { label: string; value: string; start: number; end: number };

function projection(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value !== 'object') return '';
  return Object.values(value).map(projection).filter(Boolean).join('\n');
}

function matchingText(cv: Record<string, unknown>) {
  const text = Object.entries(cv)
    .map(([key, value]) => {
      if (key !== 'sections' || !value) return projection(value);
      if (typeof value !== 'object' || Array.isArray(value)) throw new Error('Use named lists under cv.sections.');
      return Object.entries(value)
        .map(([title, entries]) => title + '\n' + projection(entries))
        .join('\n\n');
    })
    .filter(Boolean)
    .join('\n')
    .trim();
  if (!text || text.length > 20000) throw new Error('Include 1–20,000 characters of résumé content under cv.');
  return text;
}

//= openspec/changes/support-rendercv-yaml/specs/rendercv-workspace/spec.md#requirement-native-editing
//# ResumeGPT SHALL preview native RenderCV YAML and support structured and source edits while preserving untouched document fields.
export function inspectYaml(source: string) {
  if (new TextEncoder().encode(source).length > MAX_BYTES || source.includes('\0')) throw new Error(SIZE);
  const doc = parseDocument(source, { prettyErrors: false, stringKeys: true, strict: true });
  const issue = doc.errors[0] ?? doc.warnings[0];
  if (issue)
    throw new Error(
      'Check YAML syntax and duplicate keys near line ' + source.slice(0, issue.pos[0]).split('\n').length + '.',
    );
  let nodes = 0;
  visit(doc, (_key, node, path) => {
    if (!node || typeof node !== 'object') return;
    if (
      ++nodes > 5000 ||
      path.length > 40 ||
      isAlias(node) ||
      ('anchor' in node && node.anchor) ||
      ('tag' in node && node.tag)
    )
      throw new Error(UNSAFE);
  });
  const cv = doc.get('cv', true);
  if (!isMap(cv)) throw new Error('Add a top-level cv mapping with your résumé fields.');
  const fields: Field[] = [];
  function collect(node: unknown, label: string) {
    if (isMap(node)) {
      for (const pair of node.items) collect(pair.value, (label + ' ' + String(pair.key)).trim());
    } else if (isSeq(node)) {
      node.items.forEach((item, index) => collect(item, label + ' ' + (index + 1)));
    } else if (
      isScalar(node) &&
      node.range &&
      typeof node.value === 'string' &&
      !node.value.includes('\n') &&
      !node.type?.startsWith('BLOCK') &&
      fields.length < 80
    ) {
      fields.push({ label, value: node.value, start: node.range[0], end: node.range[1] });
    }
  }
  collect(cv, '');
  const data = doc.toJS({ maxAliasCount: 0 });
  return { fields, text: matchingText(data.cv), hasOutputSettings: !!data.settings?.render_command };
}

export function editField(source: string, field: Field, value: string) {
  return source.slice(0, field.start) + JSON.stringify(value) + source.slice(field.end);
}

export async function renderYaml(source: string, owner: string) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (session?.user.id !== owner) throw new Error(errors.get('session'));
  const response = await fetch('/api/rendercv', {
    method: 'POST',
    redirect: 'error',
    cache: 'no-store',
    credentials: 'omit',
    headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/yaml' },
    body: source,
    signal: AbortSignal.timeout(35000),
  }).catch(() => {
    throw new Error(OFFLINE);
  });
  if (!response.ok) throw new Error(errors.get(await response.text()) ?? OFFLINE);
  const pdf = await response.blob();
  if (pdf.type !== 'application/pdf' || (await pdf.slice(0, 5).text()) !== '%PDF-') throw new Error(OFFLINE);
  return new File([pdf], 'rendercv.pdf', { type: pdf.type });
}
