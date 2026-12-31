import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { VerifiedDashboard } from './VerifiedDashboard';

vi.mock('../services/cooldowns', () => ({ loadCooldowns: async () => [] }));
vi.mock('../career/History', () => ({ Outcomes: () => null, Timeline: () => null }));
const db = vi.hoisted(() => ({
  list: vi.fn(),
  update: vi.fn(),
  filter: vi.fn(),
  save: vi.fn(),
}));
vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (table: string) => table === 'applications' ? {
      select: () => ({ eq: (field: string, value: boolean) => ({ eq: () => db.list(field, value) }) }),
      update: db.update,
    } : { select: () => ({ eq: async () => ({ data: [] }) }) },
  },
}));

const role = {
  id: 42, user_id: 'owner', status: 'applied', job_title: 'Engineer',
  company_name: 'Atlas', date_applied: '2020-01-01', notes: 'Keep this',
};

beforeEach(() => {
  vi.resetAllMocks();
  const write = { eq: db.filter, select: () => ({ single: db.save }) };
  db.update.mockReturnValue(write);
  db.filter.mockReturnValue(write);
});

function openDashboard(path = '/dashboard') {
  render(<MemoryRouter initialEntries={[path]}><VerifiedDashboard /></MemoryRouter>);
}

//= openspec/changes/archive-unanswered-applications/specs/application-archive/spec.md#requirement-archive-access
//# The dashboard SHALL exclude archived roles from default lists and counts and let owners search and restore them without losing application data.
it('searches the archive separately and counts a restored role after returning to the dashboard', async () => {
  let restored = false;
  db.list.mockImplementation((column, archived) => ({
    order: async () => {
      if (column !== 'is_archived') throw new Error('Missing archive scope');
      const rows = archived ? [] : [{ ...role, id: 1, company_name: 'Current' }];
      if (archived !== restored) rows.push(role);
      return { data: rows };
    },
  }));
  db.save.mockImplementation(async () => {
    restored = true;
    return { data: { id: role.id } };
  });
  openDashboard();
  expect(await screen.findByRole('button', { name: 'All 1' })).toBeVisible();
  expect(screen.queryByText('Atlas')).toBeNull();
  fireEvent.click(screen.getByRole('link', { name: 'View archive' }));
  expect(await screen.findByText('Atlas')).toBeVisible();
  expect(screen.queryByText('Current')).toBeNull();
  expect(screen.getByRole('button', { name: 'All 1' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Offers 0' }));
  expect(screen.getByRole('heading', { name: 'Archived applications' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Clear filter' }));
  expect(screen.getByRole('button', { name: 'Applied 1' })).toBeVisible();
  const search = screen.getByRole('textbox');
  fireEvent.change(search, { target: { value: 'Other' } });
  expect(screen.queryByText('Atlas')).toBeNull();
  fireEvent.change(search, { target: { value: 'atl' } });
  fireEvent.click(screen.getByRole('button', { name: 'Restore Engineer at Atlas' }));
  expect(await screen.findByText(/Restored Engineer at Atlas/)).toBeVisible();
  expect(db.update).toHaveBeenCalledWith({ archive_exempt: true });
  expect(db.filter.mock.calls).toEqual([['id', 42], ['user_id', 'owner'], ['is_archived', true]]);
  expect(screen.queryByText('Atlas')).toBeNull();
  fireEvent.click(screen.getByRole('link', { name: 'Back to applications' }));
  expect(await screen.findByRole('button', { name: 'All 2' })).toBeVisible();
  expect(screen.getByText('Atlas')).toBeVisible();
});

it('keeps the archive filter on fallback and leaves the row visible after a failed restore', async () => {
  db.list.mockReturnValueOnce({ order: async () => ({ error: 'Missing relationship' }) })
    .mockReturnValue({ order: async () => ({ data: [role] }) });
  db.save.mockResolvedValue({ data: null, error: 'Stale row' });
  openDashboard('/dashboard?view=archive');
  const button = await screen.findByRole('button', { name: 'Restore Engineer at Atlas' });
  expect(db.list.mock.calls).toEqual([['is_archived', true], ['is_archived', true]]);
  fireEvent.click(button);
  expect(await screen.findByText(/Could not restore/)).toBeVisible();
  expect(button).toBeEnabled();
  expect(screen.getByText('Atlas')).toBeVisible();
});
