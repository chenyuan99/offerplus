import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { Dashboard } from '../pages/Dashboard';
import type { ApplicationInsert } from '../types/supabase';

vi.mock('../services/cooldowns', () => ({ loadCooldowns: async () => [] }));

const { rows, insert } = vi.hoisted(() => {
  const rows: ApplicationInsert[] = [];
  const insert = vi.fn(async (batch: ApplicationInsert[]) => {
    rows.push(...batch);
    return { error: null };
  });
  return { rows, insert };
});

beforeEach(() => { rows.length = 0; });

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
      from: (table: string) => {
        if (table === 'applications') return query;
        if (table === 'resume_events') {
          const outcomes = {
            eq: () => outcomes,
            not: () => ({ data: [{ version_name: 'Systems', outcome: 'Interview' }] }),
          };
          return { select: () => outcomes };
        }
        return { select: () => ({ eq: () => ({ data: [] }) }) };
      },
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

//= openspec/changes/align-application-dashboard/specs/align-application-dashboard/spec.md#requirement-dashboard-controls
//# The dashboard SHALL place Import from Simplify beside Add application and confirmed outcomes after the application list, keeping search and Stats without duplicate Saved jobs, Reapply or manual Refresh controls.
it('groups capture actions, keeps Stats and opens outcomes below pagination by keyboard', async () => {
  const user = userEvent.setup();
  const data = Array.from({ length: 11 }, (_, id) => ({
    user_id: 'signed-in', status: 'applied' as const, job_title: 'Developer ' + id, company_name: 'Example',
    company_link: '', job_link: '', date_applied: '2026-01-01',
  }));
  rows.push(...data);
  render(<MemoryRouter><Routes>
    <Route path="/" element={<Dashboard />} />
    <Route path="/add-application" element={<h1>Application form</h1>} />
  </Routes></MemoryRouter>);
  const add = await screen.findByRole('button', { name: 'Add application' });
  const upload = screen.getByRole('button', { name: 'Import from Simplify' });
  expect(add.parentElement).toContainElement(upload);
  add.focus();
  await user.tab();
  expect(upload).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(screen.getByLabelText(/Simplify CSV file/)).toBeVisible();
  await user.keyboard(' ');
  expect(screen.queryByLabelText(/Simplify CSV file/)).toBeNull();

  expect(screen.queryByRole('link', { name: 'Reapply' })).toBeNull();
  expect(screen.queryByRole('button', { name: /Saved jobs|Refresh/i })).toBeNull();
  const stats = screen.getByRole('button', { name: 'Toggle statistics' });
  expect(screen.getByText('Total').nextElementSibling).toHaveTextContent('11');
  await user.click(stats);
  expect(screen.queryByText('Total')).toBeNull();
  expect(screen.getAllByRole('listitem')).toHaveLength(10);
  await user.click(stats);
  expect(screen.getByText('Total')).toBeVisible();
  const outcomes = screen.getByRole('button', { name: 'Confirmed outcomes by resume' });
  const next = screen.getByRole('button', { name: 'Next' });
  expect(next.compareDocumentPosition(outcomes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  outcomes.focus();
  await user.keyboard('{Enter}');
  expect(await screen.findByText(/Version · Systems/)).toBeVisible();
  await user.keyboard(' ');
  expect(outcomes).toHaveAttribute('aria-expanded', 'false');
  await user.click(add);
  expect(screen.getByRole('heading', { name: 'Application form' })).toBeVisible();
});
