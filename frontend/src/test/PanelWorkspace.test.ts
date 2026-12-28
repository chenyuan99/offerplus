import { createHash } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { confirmFile, confirmedFile } from '../career/confirmedFile';
import { panelEvidence } from '../career/panelEvidence';
import { readSummary } from '../services/panelSummary';
import type { HistoryRow } from '../career/events';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('keeps evidence and filenames private and rejects inconsistent return metadata', () => {
  const result = panelEvidence('Java', 'Required: Java SQL\nPreferred: Python', [
    {
      id: '1',
      category: 'Projects',
      organization: 'Studio',
      source: 'Private source',
      wording: 'Python',
      skills: [],
    },
  ]);
  expect(result?.groups[1]).toMatchObject({ category: 'Preferred', matched: 0, missing: 1, library: 1 });
  expect(panelEvidence('Java', '', [])).toBeNull();
  const selected = crypto.randomUUID();
  const input = {
    selected,
    label: 'Product',
    linked: null,
    linkedName: null,
    confirmedName: null,
    sentDate: null,
    confirmed: null,
    confirmedVersion: null,
    coverage: result?.coverage,
    groups: result?.groups,
    filename: 'private.pdf',
  };
  expect(readSummary(input)?.selected).toBe(selected);
  expect(JSON.stringify(readSummary(input))).not.toMatch(/private|python|java|items|source/i);
  for (const change of [
    { selected: 'bad' },
    { confirmed: selected, confirmedVersion: selected, confirmedName: 'Studio', sentDate: '2026-02-30' },
    { linked: selected, linkedName: 'Invalid\nName' },
    { sentDate: '2025-03-12' },
    { coverage: 101 },
    { confirmed: selected },
    { groups: [{ category: 'Required', matched: 1, missing: 0, library: 1 }] },
  ]) {
    expect(readSummary({ ...input, ...change })).toBeNull();
  }
});

function originalFixture() {
  const bytes = Buffer.from('%PDF-1.4 synthetic endobj %%EOF');
  const event: HistoryRow = {
    id: crypto.randomUUID(),
    application_id: 7,
    version_id: crypto.randomUUID(),
    version_name: 'Example',
    kind: 'employer',
    method: 'Portal',
    employer: 'Studio',
    role: 'Designer',
    occurred_on: '2026-01-01',
    file_name: 'same.pdf',
    checksum: createHash('sha256').update(bytes).digest('hex'),
    resume_text: 'Example',
    description: 'Example',
    requisition: null,
    role_profile: null,
    correction: null,
    outcome: null,
    outcome_source: null,
    referred: null,
  };
  const state = { explicit: false, corrupt: false, writes: 0, corruptAfter: false };
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
    const { pathname, searchParams } = new URL(url);
    if (pathname.endsWith('/confirm_original_event')) {
      expect(JSON.parse(String(options.body))).toEqual({
        p_owner: 'owner',
        p_event: event.id,
        p_application: 7,
        p_previous: event.id,
        p_checksum: event.checksum,
        p_version: event.version_id,
      });
      state.writes++;
      state.explicit = true;
      state.corrupt = state.corruptAfter;
      return Response.json(event.id);
    }
    expect(searchParams.get('user_id')).toBe('eq.owner');
    if (pathname.endsWith('/resume_confirmations')) {
      return Response.json([
        {
          event_id: event.id,
          confirmed_file_event: state.explicit ? event.id : null,
          resume_version_id: event.version_id,
        },
      ]);
    }
    expect(searchParams.get('id')).toBe('eq.' + event.id);
    return Response.json({ ...event, document: '\\x' + (state.corrupt ? '00' : bytes.toString('hex')) });
  });
  return { event, state };
}

it('never treats an inferred event, cancelled action, other job or recruiter as a submitted file', async () => {
  const { event, state } = originalFixture();
  expect(await confirmedFile('owner', 7)).toMatchObject({ id: null, versionId: event.version_id });
  await expect(confirmFile('owner', 8, event)).rejects.toThrow();
  await expect(confirmFile('owner', 7, { ...event, kind: 'recruiter' })).rejects.toThrow();
  vi.stubGlobal('confirm', () => false);
  expect(await confirmFile('owner', 7, event)).toBe(false);
  expect(state.writes).toBe(0);
});

it('checks the original before and after confirmation and allows an exact retry', async () => {
  const { event, state } = originalFixture();
  const prompt = vi.fn(() => true);
  vi.stubGlobal('confirm', prompt);
  state.corrupt = true;
  await expect(confirmFile('owner', 7, event)).rejects.toThrow(/integrity/);
  expect(prompt).not.toHaveBeenCalled();
  state.corrupt = false;
  state.corruptAfter = true;
  await expect(confirmFile('owner', 7, event)).rejects.toThrow(/integrity/);
  state.corrupt = state.corruptAfter = false;
  expect(await confirmFile('owner', 7, event)).toBe(true);
  expect(await confirmedFile('owner', 7)).toMatchObject({
    id: event.id,
    versionId: event.version_id,
    checksum: event.checksum,
  });
});
