import { CsvError, parse } from 'csv-parse/browser/esm/sync';
import { website } from './applicationTracker';
import type { ApplicationInsert, ApplicationStatus } from '../types/supabase';

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 2000;
export interface ImportPreview {
  records: ApplicationInsert[];
  errors: string[];
}
const aliases: Record<string, string> = {
  jobtitle: 'title',
  position: 'title',
  role: 'title',
  joblink: 'job',
  joburl: 'job',
  companylink: 'companyUrl',
  companyurl: 'companyUrl',
  companyname: 'company',
  company: 'company',
  status: 'status',
  dateapplied: 'date',
  applicationdate: 'date',
  applieddate: 'date',
  notes: 'notes',
};
const statuses: Record<string, ApplicationStatus> = {
  applied: 'applied',
  application: 'applied',
  'in progress': 'in_progress',
  in_progress: 'in_progress',
  interviewing: 'in_progress',
  interview: 'in_progress',
  oa: 'oa',
  'online assessment': 'oa',
  vo: 'vo',
  onsite: 'vo',
  'on-site': 'vo',
  'virtual onsite': 'vo',
  offer: 'offer',
  rejected: 'rejected',
  accepted: 'accepted',
};
function link(value: string, field: string): string {
  if (!value) return '';
  const url = website(value);
  if (!/^https?:\/\/[^/\s]/i.test(value) || !url || url.username || url.password)
    throw new Error(`${field} must be an absolute HTTP(S) URL without credentials`);
  return url.href;
}

function calendarDay(year: string, month: string, day: string) {
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (
    date.getUTCFullYear() !== Number(year) ||
    date.getUTCMonth() !== Number(month) - 1 ||
    date.getUTCDate() !== Number(day)
  )
    throw new Error('Invalid Date Applied');
  return date;
}

function appliedDate(value: string): string {
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (us) return calendarDay(us[3], us[1], us[2]).toISOString();

  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(value);
  const exported =
    /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) ([A-Z][a-z]{2}) (\d{2}) (\d{4}) \d{2}:\d{2}:\d{2} GMT[+-]\d{4}(?: \([^\n]*\))?$/.exec(
      value,
    );
  if (iso) {
    calendarDay(iso[1], iso[2], iso[3]);
    if (value.includes('T') && !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) {
      throw new Error('Date Applied timestamps require a time zone (Z or a UTC offset)');
    }
  } else if (exported) {
    const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
    calendarDay(exported[3], String(months.indexOf(exported[1]) + 1), exported[2]);
  } else {
    throw new Error('Unsupported Date Applied');
  }
  const time = Date.parse(value);
  if (!Number.isFinite(time)) throw new Error('Invalid Date Applied');
  return new Date(time).toISOString();
}

function readRows(text: string) {
  if (new TextEncoder().encode(text).length > MAX_IMPORT_BYTES)
    throw new Error('CSV must be 2 MiB or smaller');
  try {
    return parse(text, {
      bom: true,
      skip_empty_lines: true,
      trim: true,
      max_record_size: MAX_IMPORT_BYTES,
      to: MAX_IMPORT_ROWS + 2,
    });
  } catch (error) {
    if (!(error instanceof CsvError)) throw error;
    error.message = `Record ${Number(error.records ?? 0) + 1}, field ${Number(error.index ?? 0) + 1} has malformed CSV. Check quotes and column counts.`;
    throw error;
  }
}

function mapApplication(headers: string[], row: string[]): ApplicationInsert {
  const values = Object.fromEntries(headers.map((h, j) => [h, row[j]?.trim() || '']));
  if (!values.title) throw new Error('Job Title is required');
  const key = values.status.toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(statuses, key))
    throw new Error(`Unsupported status: ${values.status || '(empty)'}`);
  const status = statuses[key];
  const job_link = link(values.job || '', 'Job Link');
  const company_link = link(values.companyUrl || '', 'Company Link');
  const company_name = values.company || (company_link ? new URL(company_link).hostname : '');
  if (!company_name) throw new Error('Company Name or Company Link is required');
  return {
    job_title: values.title,
    company_name,
    job_link,
    company_link,
    status,
    date_applied: appliedDate(values.date),
    notes: values.notes || '',
  };
}

//= openspec/changes/import-from-simplify/specs/application-import/spec.md#requirement-validate-supported-csv-exports
//# The system SHALL parse quoted CSV, BOM and CRLF, map documented headers and statuses, and reject files over 2 MiB, over 2,000 rows, missing required columns, malformed rows, invalid dates, unsafe links and unknown statuses before writes.
export function parseSimplifyCsv(text: string): ImportPreview {
  const rows = readRows(text);
  if (rows.length < 2) throw new Error('CSV must contain a header and at least one application');
  if (rows.length - 1 > MAX_IMPORT_ROWS) throw new Error('CSV cannot exceed 2,000 applications');
  const headers = rows[0].map((h) => {
    const key = h
      .toLowerCase()
      .split(/[^a-z]/)
      .join('');
    return Object.prototype.hasOwnProperty.call(aliases, key) ? aliases[key] : '';
  });
  for (const key of ['title', 'status', 'date'])
    if (!headers.includes(key)) throw new Error(`Missing required column: ${key}`);
  if (!headers.includes('company') && !headers.includes('companyUrl'))
    throw new Error('Missing Company Name or Company Link column');
  if (headers.filter(Boolean).length !== new Set(headers.filter(Boolean)).size)
    throw new Error('Duplicate mapped columns');
  const result: ImportPreview = { records: [], errors: [] };
  rows.slice(1).forEach((row, i) => {
    try {
      result.records.push(mapApplication(headers, row));
    } catch (error) {
      result.errors.push(`Record ${i + 2}: ${error instanceof Error ? error.message : 'Invalid row'}`);
    }
  });
  return result;
}

function normalizePath(url: URL) {
  const kept = new URLSearchParams();
  for (const [key, value] of url.searchParams) {
    if (!/^(?:utm_|(?:trackingId|refId|source|ref|gclid|fbclid)$)/i.test(key)) kept.append(key, value);
  }
  kept.sort();
  url.search = kept.toString();
  if (url.pathname.endsWith('/') && url.pathname.length > 1) url.pathname = url.pathname.slice(0, -1);
}

export function applicationIdentity(
  app: Pick<ApplicationInsert, 'job_link' | 'company_name' | 'job_title' | 'date_applied'>,
): string {
  const url = website(app.job_link);
  if (url) {
    normalizePath(url);
    // Hash routers use the fragment as the posting path. Ordinary page anchors are disposable.
    if (/^#!?\//.test(url.hash)) {
      const route = new URL(url.origin + url.hash.slice(url.hash.indexOf('/')));
      normalizePath(route);
      url.hash = route.pathname + route.search;
    } else {
      url.hash = '';
    }
    return `url:${url.href}`;
  }
  return JSON.stringify([
    (app.company_name ?? '').trim().toLowerCase(),
    (app.job_title ?? '').trim().toLowerCase(),
    Number.isFinite(Date.parse(app.date_applied))
      ? new Date(app.date_applied).toISOString().slice(0, 10)
      : '',
  ]);
}
