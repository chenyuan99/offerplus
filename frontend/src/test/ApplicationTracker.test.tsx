import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { ApplicationForm } from '../components/ApplicationForm';
import { CompanyLogo } from '../components/CompanyLogo';
import { Dashboard } from '../pages/Dashboard';
import { displayDate, website } from '../utils/applicationTracker';

afterEach(() => vi.unstubAllEnvs());

const { create, order } = vi.hoisted(() => ({ create: vi.fn(), order: vi.fn() }));
vi.mock('../services/api', () => ({ applicationsService: { create } }));
vi.mock('../services/cooldowns', () => ({ loadCooldowns: async () => [] }));
vi.mock('../lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ order, eq: () => ({ order }) }) }) },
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

//= openspec/changes/align-application-dashboard/specs/align-application-dashboard/spec.md#requirement-employer-logos
//# The dashboard SHALL use the employer website or name for the logo and show employer initials if the image is unavailable.
it('looks up name-only employers and uses their initials when the logo is missing', async () => {
  vi.stubEnv('NEXT_PUBLIC_LOGO_DEV_TOKEN', 'test-key');
  const employers = [
    ['Google', 'G'], ['LG Ad Solutions', 'LG'], ['The Voleon Group', 'VG'],
    ['Huxley', 'H'], ['Waymo', 'W'],
  ];
  order.mockResolvedValue({ data: employers.map(([name], id) => ({
    id, company_name: name, company_link: null, job_title: 'Engineer', status: 'applied',
    date_applied: '2026-08-01',
  })) });
  render(<MemoryRouter><Dashboard /></MemoryRouter>);
  for (const [name, initials] of employers) {
    const image = await screen.findByRole('img', { name: name + ' logo' });
    expect(image).toHaveAttribute('width', '40');
    expect(image).toHaveAttribute('height', '40');
    const url = new URL(image.getAttribute('src') ?? '');
    expect(url.origin).toBe('https://img.logo.dev');
    expect(url.pathname).toBe('/name/' + encodeURIComponent(name));
    expect(url.searchParams.get('fallback')).toBe('404');
    fireEvent.error(image);
    expect(screen.getByText(initials)).toBeVisible();
  }
  expect(screen.queryByText('CO')).toBeNull();
});

it('uses the employer domain, ignores shared hosts and retries on a changed website', () => {
  vi.stubEnv('NEXT_PUBLIC_LOGO_DEV_TOKEN', 'test-key');
  const { rerender } = render(<CompanyLogo companyName="A & B" companyLink="https://www.linkedin.com/company/ab?private=1" />);
  const image = screen.getByRole('img');
  expect(image.getAttribute('src')).toContain('/name/A%20%26%20B?');
  expect(image.getAttribute('src')).not.toContain('private');
  fireEvent.error(image);
  expect(screen.getByText('AB')).toBeVisible();
  rerender(<CompanyLogo companyName="A & B" companyLink="https://careers.example.co.uk/job?private=1" />);
  const url = new URL(screen.getByRole('img').getAttribute('src') ?? '');
  expect(url.pathname).toBe('/example.co.uk');
  expect(url.searchParams.has('private')).toBe(false);
});

it('shows initials without a configured key and avoids requests for unknown employers', () => {
  vi.stubEnv('NEXT_PUBLIC_LOGO_DEV_TOKEN', '');
  const { rerender } = render(<CompanyLogo companyName="Waymo" />);
  expect(screen.getByText('W')).toBeVisible();
  vi.stubEnv('NEXT_PUBLIC_LOGO_DEV_TOKEN', 'test-key');
  rerender(<CompanyLogo companyName="" />);
  expect(screen.queryByRole('img')).toBeNull();
});

it('handles website imports without a scheme and keeps query parameters out of logo requests', () => {
  vi.stubEnv('NEXT_PUBLIC_LOGO_DEV_TOKEN', 'test-key');
  render(<CompanyLogo companyName="Google" companyLink="www.google.com/jobs?private=1" />);
  const src = screen.getByRole('img').getAttribute('src');
  expect(src).toContain('img.logo.dev/google.com?');
  expect(src).not.toContain('private');
});

const trackedRole = {
  id: 1, company_name: 'Atlas', job_title: 'Backend Engineer',
  status: 'applied', date_applied: '2026-01-01',
};

it('opens the application form from the first application prompt', async () => {
  order.mockResolvedValue({ data: [] });
  render(<MemoryRouter><Routes>
    <Route path="/" element={<Dashboard />} />
    <Route path="/add-application" element={<h1>New application</h1>} />
  </Routes></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Add your first application' }));
  expect(screen.getByRole('heading', { name: 'New application' })).toBeVisible();
});

it('restores roles when a search with no matches is cleared', async () => {
  order.mockResolvedValue({ data: [trackedRole] });
  render(<MemoryRouter><Dashboard /></MemoryRouter>);
  const search = await screen.findByRole('textbox', { name: 'Search by job title or company' });
  fireEvent.change(search, { target: { value: 'Design' } });
  expect(screen.getByText('No matches for “Design”')).toBeVisible();
  expect(screen.queryByText('Add your first application')).toBeNull();
  expect(screen.queryByText(trackedRole.job_title)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
  expect(search).toHaveValue('');
  expect(screen.getByText(trackedRole.job_title)).toBeVisible();
});

it('clears an unmatched status filter without losing the application', async () => {
  order.mockResolvedValue({ data: [trackedRole] });
  render(<MemoryRouter initialEntries={['/dashboard?status=offer']}><Dashboard /></MemoryRouter>);
  expect(await screen.findByText('No applications match this filter')).toBeVisible();
  expect(screen.queryByText('Add your first application')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Clear filter' }));
  expect(screen.getByText(trackedRole.job_title)).toBeVisible();
});

it('reloads on return and retries failed reads without a manual Refresh control', async () => {
  order.mockResolvedValueOnce({ data: [] })
    .mockResolvedValueOnce({ error: 'offline' })
    .mockResolvedValueOnce({ error: 'offline' })
    .mockResolvedValue({ data: [trackedRole] });
  render(<MemoryRouter><Dashboard /></MemoryRouter>);
  expect(await screen.findByText('No applications found')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Refresh' })).toBeNull();
  fireEvent.focus(window);
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
  expect(await screen.findByText(trackedRole.job_title)).toBeVisible();
  expect(screen.queryByRole('alert')).toBeNull();
});
