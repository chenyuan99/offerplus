import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getStatusStyle, STATUS_STYLES, UNKNOWN_STATUS_CLASS } from '../lib/applicationStatus';

describe('application status map', () => {
  it('uses the colors from the DESIGN.md status table', () => {
    expect(STATUS_STYLES.offer.className).toBe('bg-green-100 text-green-800');
    expect(STATUS_STYLES.accepted.className).toBe('bg-green-100 text-green-800');
    expect(STATUS_STYLES.rejected.className).toBe('bg-red-100 text-red-800');
    expect(STATUS_STYLES.vo.className).toBe('bg-yellow-100 text-yellow-800');
    expect(STATUS_STYLES.oa.className).toBe('bg-blue-100 text-blue-800');
    for (const status of ['applied', 'in_progress', 'interview'] as const) {
      expect(STATUS_STYLES[status].className).toBe('bg-gray-100 text-gray-800');
    }
  });

  it('matches stored values and display strings to the same style', () => {
    expect(getStatusStyle('in_progress')).toEqual(getStatusStyle('In Progress'));
    expect(getStatusStyle('Accepted')).toBe(STATUS_STYLES.accepted);
    expect(getStatusStyle('Applied').label).toBe('Applied');
  });

  it('keeps the text of unrecognized statuses and colors them gray', () => {
    expect(getStatusStyle('Withdrawn')).toEqual({ label: 'Withdrawn', className: UNKNOWN_STATUS_CLASS });
    expect(getStatusStyle('constructor').label).toBe('constructor');
    expect(getStatusStyle(undefined).label).toBe('Unknown');
  });

  it('only uses classes that have a dark theme override', () => {
    const css = readFileSync(resolve(__dirname, '../styles/theme.css'), 'utf8');
    const classes = new Set(Object.values(STATUS_STYLES).flatMap(({ className }) => className.split(' ')));
    for (const name of classes) expect(css).toMatch(new RegExp(String.raw`html\[data-theme="dark"\][^{]*\.${name}\b`));
  });
});
