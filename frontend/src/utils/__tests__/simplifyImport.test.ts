import { describe, it, expect } from 'vitest';
import { parseSimplifyCsv, applicationIdentity, MAX_IMPORT_ROWS } from '../simplifyImport';
const header = 'Job Title,Job Link,Company Link,Status,Date Applied,Notes';
const row = 'Engineer,https://example.com/jobs/1,https://example.com,Applied,2026-11-24,';
//= openspec/changes/import-from-simplify/specs/application-import/spec.md#requirement-validate-supported-csv-exports
//# The system SHALL parse quoted CSV, BOM and CRLF, map documented headers and statuses, and reject files over 2 MiB, over 2,000 rows, missing required columns, malformed rows, invalid dates, unsafe links and unknown statuses before writes.
describe('Simplify CSV', () => {
  it('supports BOM, CRLF, escaped quotes, commas and multiline notes', () => {
    const result = parseSimplifyCsv(
      '\uFEFF' +
        header +
        '\r\n"Engineer, II",https://example.com/jobs/1,https://example.com,Applied,2026-11-24,"a ""quote""\nnext line"',
    );
    expect(result.errors).toEqual([]);
    expect(result.records[0]).toMatchObject({
      job_title: 'Engineer, II',
      status: 'applied',
      notes: 'a "quote"\nnext line',
    });
  });
  it('accepts sample dates and optional names', () => {
    const result = parseSimplifyCsv(
      'Position,Company,Status,Application Date\nEngineer,Acme,Interview,Sat Jun 21 2025 23:03:23 GMT-0400 (Eastern Daylight Time)',
    );
    expect(result.records[0]).toMatchObject({
      company_name: 'Acme',
      status: 'in_progress',
      date_applied: '2025-06-22T03:03:23.000Z',
    });
  });
  it.each([
    '2026-02-30',
    '2025-06-21T23:30:00',
    '13/24/2026',
    '',
    'tomorrow',
    'Mon Feb 30 2026 12:00:00 GMT-0400 (Eastern Daylight Time)',
  ])('rejects date %s', (date) => {
    expect(parseSimplifyCsv(header + '\n' + row.replace('2026-11-24', date)).errors[0]).toContain(
      'Record 2:',
    );
  });
  it('rejects unsafe URLs and unknown statuses', () => {
    expect(
      parseSimplifyCsv(header + '\n' + row.replace('https://example.com/jobs/1', 'javascript:alert(1)'))
        .errors,
    ).toHaveLength(1);
    expect(parseSimplifyCsv(header + '\n' + row.replace('Applied', 'mystery')).errors).toHaveLength(1);
  });
  it('rejects malformed, missing/duplicate columns and oversized inputs', () => {
    expect(() => parseSimplifyCsv('Title\nEngineer')).toThrow('Missing');
    expect(() => parseSimplifyCsv(header + '\n"unfinished')).toThrow();
    expect(() => parseSimplifyCsv(header + ',Position\n' + row + ',Other')).toThrow('Duplicate');
    expect(() => parseSimplifyCsv('x'.repeat(2 * 1024 * 1024 + 1))).toThrow('2 MiB');
    expect(() =>
      parseSimplifyCsv(
        header +
          '\n' +
          Array(MAX_IMPORT_ROWS + 1)
            .fill(row)
            .join('\n'),
      ),
    ).toThrow('2,000');
  });
  it('normalizes tracking but retains job identifiers', () => {
    const app = parseSimplifyCsv(header + '\n' + row).records[0];
    expect(
      applicationIdentity({
        ...app,
        job_link: 'https://example.com/jobs/1/?utm_source=x#top',
      }),
    ).toBe(applicationIdentity(app));
    expect(
      applicationIdentity({
        ...app,
        job_link: 'https://example.com/jobs/1?pid=2',
      }),
    ).not.toBe(applicationIdentity(app));
    expect(applicationIdentity({ ...app, job_link: '' })).toBe(
      applicationIdentity({ ...app, job_link: '', job_title: ' ENGINEER ' }),
    );
  });
});

it.each(['Saved', 'Wishlist', 'constructor'])('blocks %s without inventing a status', (value) => {
  expect(parseSimplifyCsv(header + '\n' + row.replace('Applied', value)).errors[0]).toMatch(
    /Record 2: Unsupported status/,
  );
});

it.each([
  ['https://example.com/jobs/1', 'https://user:pass@example.com', 'Job Link'],
  ['https://example.com,', '/relative,', 'Company Link'],
  ['https://example.com,', 'http:example.com,', 'Company Link'],
])('reports the exact invalid link column for %s with %s', (from, to, field) => {
  expect(parseSimplifyCsv(header + '\n' + row.replace(from, to)).errors[0]).toContain('Record 2: ' + field);
});

it('uses the company hostname and compares the UTC date even for legacy rows', () => {
  const app = parseSimplifyCsv(header + '\n' + row).records[0];
  expect(app.company_name).toBe('example.com');
  expect(applicationIdentity({ ...app, job_link: '' })).toBe(
    applicationIdentity({
      ...app,
      job_link: 'invalid historical link',
      date_applied: '2026-11-23T21:00:00-05:00',
    }),
  );
});

it('preserves hash-routed job IDs and strips consecutive tracking parameters', () => {
  const app = parseSimplifyCsv(header + '\n' + row).records[0];
  const key = (path: string) => applicationIdentity({ ...app, job_link: 'https://jobs.example.com/' + path });
  expect(key('#/job/123')).not.toBe(key('#/job/456'));
  expect(key('#/job/123?utm_source=x&ref=y&pid=7')).toBe(key('#/job/123?pid=7'));
  expect(key('?utm_source=x&ref=y&pid=7#top')).toBe(key('?pid=7'));
});

it('converts explicit offsets to a consistent UTC day', () => {
  const text = row.replace('2026-11-24', '2025-06-21T23:30:00-07:00');
  expect(parseSimplifyCsv(header + '\n' + text).records[0].date_applied).toBe('2025-06-22T06:30:00.000Z');
});
