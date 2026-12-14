import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CooldownTracker } from '../components/CooldownTracker';
import { H1BTable } from '../components/h1b/H1BTable';
import { Companies } from '../pages/Companies';
import { JobPostings } from '../pages/JobPostings';
import { SavedJobs } from '../pages/Extension';
import RegisterPage from '../pages/RegisterPage';
import Login from '../pages/auth/Login';
import CheckEmail from '../pages/auth/CheckEmail';
import { today } from '../utils/cooldowns';

const { load, send } = vi.hoisted(() => ({ load: vi.fn(), send: vi.fn() }));
vi.mock('../components/auth/LinkedInSignIn', () => ({ LinkedInSignIn: () => null }));
vi.mock('../lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ order: load, neq: () => ({ returns: load }) }) }) },
}));
vi.mock('../services/authService', () => ({ authService: { signInWithMagicLink: send } }));
vi.mock('../components/auth/Auth', () => ({ default: () => <form aria-label="Register" /> }));
vi.mock('../components/CompanyLogo', () => ({ CompanyLogo: () => null }));

afterEach(() => {
  vi.restoreAllMocks();
  load.mockReset();
  send.mockReset();
});

const pose = (mood: string) => document.querySelector(`[data-owlffer="${mood}"]`);

//= openspec/changes/integrate-owlffer-discovery/specs/discovery-feedback/spec.md#requirement-search-results
//# Company, job and H-1B searches SHALL pair empty results with a searching pose and withhold the empty message on loading or failure.
describe('search feedback', () => {
  const pages = [
    { Page: Companies, placeholder: 'Search companies...', failure: /Failed to load companies/ },
    { Page: JobPostings, placeholder: 'Search by company or job title...', failure: /Failed to load job postings/ },
  ];
  it.each(pages)('keeps the same illustration while refining $placeholder', async ({ Page, placeholder }) => {
    load.mockResolvedValue({ data: [{ id: 'fixture', company_name: 'Example', title: 'Analyst' }] });
    render(<MemoryRouter><Page /></MemoryRouter>);
    expect(pose('searching')).toBeNull();
    const input = await screen.findByPlaceholderText(placeholder);
    expect(pose('searching')).toBeNull();
    fireEvent.change(input, { target: { value: 'zzz' } });
    const first = pose('searching');
    expect(first).toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'zzzz' } });
    expect(pose('searching')).toBe(first);
    fireEvent.change(input, { target: { value: '' } });
    expect(pose('searching')).toBeNull();
  });

  it.each(pages)('keeps failed results distinct from empty results for $failure', async ({ Page, failure }) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    load.mockResolvedValue({ error: { message: 'offline' } });
    render(<MemoryRouter><Page /></MemoryRouter>);
    expect(await screen.findByText(failure)).toBeVisible();
    expect(pose('searching')).toBeNull();
    expect(screen.queryByText(/^No (companies|job postings)/)).toBeNull();
  });

  it('keeps the empty message hidden until the filing request finishes', () => {
    const props = {
      data: { data: [], totalRecords: 0, currentPage: 1, totalPages: 0, pageSize: 50,
        hasNextPage: false, hasPreviousPage: false },
      sortConfig: { column: null, direction: 'asc' as const },
      onSort: vi.fn(), onPageChange: vi.fn(), onPageSizeChange: vi.fn(),
    };
    const { rerender } = render(<H1BTable {...props} loading />);
    expect(screen.queryByText('No applications found')).toBeNull();
    expect(pose('searching')).toBeNull();
    rerender(<H1BTable {...props} />);
    expect(pose('searching')).toBeInTheDocument();
    expect(screen.getByText(/Try adjusting your filters/)).toBeVisible();
  });
});

//= openspec/changes/integrate-owlffer-discovery/specs/discovery-feedback/spec.md#requirement-account-feedback
//# Login and registration SHALL greet visitors and show mail on the email instructions screen and after a successful login link request.
describe('account feedback', () => {
  it('greets visitors on registration and accompanies the email instructions with mail', () => {
    const { rerender } = render(<MemoryRouter><RegisterPage /></MemoryRouter>);
    expect(pose('hello')).toBeInTheDocument();
    expect(screen.getByRole('form')).toBeVisible();
    rerender(<MemoryRouter><CheckEmail /></MemoryRouter>);
    expect(pose('mail')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  });

  it('shows mail only on confirmed success and resets when editing the address', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    send.mockResolvedValueOnce({ error: new Error('Request failed') }).mockResolvedValueOnce({ error: null });
    render(<MemoryRouter><Login /></MemoryRouter>);
    const email = screen.getByLabelText('Email address');
    const submit = screen.getByRole('button', { name: 'Send magic link' });
    expect(pose('hello')).toBeInTheDocument();
    fireEvent.change(email, { target: { value: 'visitor@example.test' } });
    fireEvent.click(submit);
    expect(await screen.findByText('Request failed')).toBeVisible();
    expect(pose('mail')).toBeNull();
    fireEvent.click(submit);
    expect(pose('mail')).toBeNull();
    expect(await screen.findByText('Check your email for the login link.')).toBeVisible();
    expect(pose('mail')).toBeInTheDocument();
    fireEvent.change(email, { target: { value: 'another@example.test' } });
    expect(pose('mail')).toBeNull();
    expect(screen.queryByText('Check your email for the login link.')).toBeNull();
  });
});

//= openspec/changes/integrate-owlffer-discovery/specs/discovery-feedback/spec.md#requirement-cooldown-guidance
//# The cooldown panel SHALL show at most one pose, prioritizing active or unknown expiry over expired records and withholding feedback on errors.
describe('cooldown guidance', () => {
  const expired = { id: 1, company_name: 'Example', starts_on: '2000-01-01', eligible_on: today() };
  it.each([null, '2999-01-01'])('prioritizes an active restriction ending on %s', async eligible_on => {
    load.mockResolvedValue({ data: [expired, { ...expired, id: 2, eligible_on }] });
    render(<CooldownTracker />);
    expect(await screen.findByText(/still active/)).toBeVisible();
    expect(document.querySelectorAll('[data-owlffer]')).toHaveLength(1);
    expect(pose('waiting')).toBeInTheDocument();
  });

  it('reminds users to verify policy on the recorded date', async () => {
    load.mockResolvedValue({ data: [expired] });
    render(<CooldownTracker />);
    expect(await screen.findByText(/Verify the employer/)).toBeVisible();
    expect(pose('discovery')).toBeInTheDocument();
  });

  it('ignores cleared and scheduled entries', async () => {
    load.mockResolvedValue({ data: [
      { ...expired, cleared_at: today() },
      { ...expired, id: 2, starts_on: '2999-01-01', eligible_on: null },
    ] });
    render(<CooldownTracker />);
    expect(await screen.findByText(/Scheduled from/)).toBeVisible();
    expect(document.querySelector('[data-owlffer]')).toBeNull();
  });

  it('withholds guidance on failure', async () => {
    load.mockResolvedValue({ error: { message: 'offline' } });
    render(<CooldownTracker />);
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(document.querySelector('[data-owlffer]')).toBeNull();
  });
});

//= openspec/changes/integrate-owlffer-discovery/specs/discovery-feedback/spec.md#requirement-saved-jobs
//# Saved jobs SHALL show the calm pose only for a successfully loaded empty list.
it('distinguishes empty, unavailable and populated saved lists', async () => {
  load.mockResolvedValueOnce({ data: [] })
    .mockResolvedValueOnce({ error: { message: 'offline' } })
    .mockResolvedValueOnce({ data: [{ id: 'fixture', job_title: 'Analyst', job_url: 'https://example.test/job' }] });
  render(<MemoryRouter><SavedJobs /></MemoryRouter>);
  expect(pose('calm')).toBeNull();
  expect(await screen.findByText(/Save a listing/)).toBeVisible();
  expect(pose('calm')).toBeInTheDocument();
  fireEvent.focus(window);
  expect(await screen.findByRole('alert')).toBeVisible();
  expect(pose('calm')).toBeNull();
  fireEvent.focus(window);
  expect(await screen.findByText(/Analyst/)).toBeVisible();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(pose('calm')).toBeNull();
});
