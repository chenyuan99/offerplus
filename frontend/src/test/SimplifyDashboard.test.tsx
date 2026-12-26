import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { Dashboard } from '../pages/Dashboard';
import type { ApplicationInsert } from '../types/supabase';

vi.mock('../components/CooldownTracker', () => ({ CooldownTracker: () => null }));
vi.mock('../career/History', () => ({ Outcomes: () => null, Timeline: () => null }));

const { rows, insert } = vi.hoisted(() => {
  const rows: ApplicationInsert[] = [];
  const insert = vi.fn(async (batch: ApplicationInsert[]) => {
    rows.push(...batch);
    return { error: null };
  });
  return { rows, insert };
});

vi.mock('../lib/supabase', () => {
  const user = { id: 'signed-in' };
  const query = {
    select: () => query,
    order: (_column: string, sort?: object) =>
      sort ? { data: rows.map((row, id) => ({ ...row, id })) } : query,
    eq: () => query,
    range: () => ({ data: rows }),
    insert,
  };
  return {
    supabase: {
      from: (table: string) =>
        table === 'applications' ? query : { select: () => ({ eq: () => ({ data: [] }) }) },
      auth: {
        getSession: async () => ({ data: { session: { user } } }),
        getUser: async () => ({ data: { user } }),
      },
    },
  };
});

//= openspec/changes/import-from-simplify/specs/application-import/spec.md#requirement-confirm-import-from-dashboard
//# The dashboard SHALL support preview, cancellation, guarded confirmation, counts and refresh on success, and retry with visible errors on failure.
it('imports the example once and refreshes the dashboard without overwriting edits on retry', async () => {
  render(
    <MemoryRouter>
      <Dashboard />
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Import from Simplify' }));
  const csv =
    'Job Title,Company Name,Job Link,Status,Date Applied,Notes\n"Engineer, Backend",Example Labs,https://example.com/jobs/42,Interview,2025-06-21,"Recruiter call, next week"';
  const file = new File([csv], 'applications.csv', { type: 'text/csv' });
  async function confirmFile() {
    fireEvent.change(screen.getByLabelText(/Simplify CSV file/), { target: { files: [file] } });
    fireEvent.click(await screen.findByRole('button', { name: 'Import applications' }));
  }
  await confirmFile();
  await screen.findByText('1 imported, 0 skipped.');
  expect(rows[0]).toMatchObject({
    user_id: 'signed-in',
    status: 'in_progress',
    notes: 'Recruiter call, next week',
  });
  rows[0].notes = 'Edited';
  await confirmFile();
  await screen.findByText('0 imported, 1 skipped.');
  expect(insert).toHaveBeenCalledOnce();
  expect(rows[0].notes).toBe('Edited');
  expect(screen.getAllByRole('button', { name: 'Edit Engineer, Backend at Example Labs' })).toHaveLength(1);
});
