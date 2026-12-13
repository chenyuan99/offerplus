import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { ApplicationForm } from '../components/ApplicationForm';
import { Dashboard } from '../pages/Dashboard';
import { displayDate, website } from '../utils/applicationTracker';

const { create, order } = vi.hoisted(() => ({ create: vi.fn(), order: vi.fn() }));
vi.mock('../services/api', () => ({ applicationsService: { create } }));
vi.mock('../components/CooldownTracker', () => ({ CooldownTracker: () => null }));
vi.mock('../lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ order }) }) },
}));

//= openspec/changes/align-application-dashboard/specs/align-application-dashboard/spec.md#requirement-application-list
//# The dashboard SHALL expose Edit for each role on phones and count pending applications separately from offers received.
it('counts pending roles and offers, searches by employer and opens the matching editor', async () => {
  order.mockResolvedValue({ data: ['interview', 'accepted', 'offer', 'rejected'].map((status, id) => ({
    id, status, company_name: 'Company ' + id, job_title: 'Engineer', company_link: null,
    date_applied: '2026-01-01', job_link: 'javascript:void(0)',
  })) });
  render(<MemoryRouter><Routes>
    <Route path="/" element={<Dashboard />} />
    <Route path="/edit/1" element={<h1>Editing offer</h1>} />
  </Routes></MemoryRouter>);
  expect((await screen.findByText('Active')).nextElementSibling).toHaveTextContent('1');
  expect(screen.getByText('Offers received').nextElementSibling).toHaveTextContent('2');
  expect(screen.queryByRole('link', { name: 'Engineer' })).toBeNull();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Company 1' } });
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Edit Engineer at Company 1' }));
  expect(screen.getByText('Editing offer')).toBeVisible();
});

//= openspec/changes/align-application-dashboard/specs/align-application-dashboard/spec.md#requirement-application-capture
//# The web form SHALL save the chosen application date and optional job and company URLs.
it('persists date, status and both links', async () => {
  const done = vi.fn();
  render(<MemoryRouter><ApplicationForm onSuccess={done} /></MemoryRouter>);
  const enter = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  enter(/Company Name/, 'Atlas');
  enter(/Job Title/, 'Developer');
  enter(/Status/, 'interview');
  enter(/Applied on/, '2026-02-01');
  enter(/Job posting URL/, 'https://example.org/jobs/1');
  enter(/Company website/, 'https://example.org');
  fireEvent.click(screen.getByText('Create Application'));
  await waitFor(() => expect(done).toHaveBeenCalledOnce());
  expect(create).toHaveBeenCalledWith(expect.objectContaining({
    date_applied: '2026-02-01', status: 'interview',
    job_link: 'https://example.org/jobs/1', company_link: 'https://example.org',
  }));
});

it('preserves imported employer text without turning it into a link', async () => {
  order.mockResolvedValue({ data: [{
    id: 42, status: 'applied', company_link: 'Atlas Software', job_title: 'Analyst', date_applied: '2026-01-01',
  }] });
  render(<MemoryRouter><Dashboard /></MemoryRouter>);
  expect(await screen.findByRole('button', { name: 'Edit Analyst at Atlas Software' })).toBeVisible();
  expect(screen.getByText('Atlas Software').closest('a')).toBeNull();
});

it('keeps date-only values in the same day and handles missing or malformed links', () => {
  expect(displayDate('2026-01-01')).toBe('Jan 1, 2026');
  expect(website('Atlas')).toBeUndefined();
  expect(website(null)).toBeUndefined();
  expect(website('https://example.org/jobs')?.hostname).toBe('example.org');
});
