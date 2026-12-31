import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, parsePath, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApplicationForm } from '../components/ApplicationForm';
import { VerifiedDashboard } from './VerifiedDashboard';
import { EditApplication } from '../pages/EditApplication';

const db = vi.hoisted(() => ({
  create: vi.fn(), list: vi.fn(), read: vi.fn(), matchStatus: vi.fn(), write: vi.fn(),
}));
vi.mock('../services/api', () => ({ applicationsService: { create: db.create } }));
vi.mock('../services/cooldowns', () => ({ loadCooldowns: async () => [] }));
vi.mock('../lib/supabase', () => ({
  supabase: { from: () => ({
    select: () => ({ order: db.list, eq: () => ({ eq: () => ({ order: db.list }), data: [], order: db.list, single: db.read }) }),
    update: () => ({ eq: () => ({ eq: db.matchStatus }) }),
  }) },
}));

const row = { id: 1, user_id: 'owner', company_name: 'Example', job_title: 'Engineer', date_applied: '2026-01-05', status: 'applied' };
const owl = (mood: string) => document.querySelector(`[data-owlffer="${mood}"]`);

beforeEach(() => {
  db.create.mockResolvedValue(row);
  db.list.mockResolvedValue({ data: [row] });
  db.read.mockResolvedValue({ data: row });
  db.matchStatus.mockReturnValue({ select: () => ({ maybeSingle: db.write }) });
  db.write.mockResolvedValue({ data: { status: 'offer' } });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

function openTracker(url: string, state?: { notice: string }) {
  render(<MemoryRouter initialEntries={[{ ...parsePath(url), state }]}>
    <Routes>
      <Route path="/dashboard" element={<VerifiedDashboard />} />
      <Route path="/edit/:id" element={<EditApplication />} />
      <Route path="/add-application" element={<ApplicationForm />} />
    </Routes>
  </MemoryRouter>);
}

//= openspec/changes/animate-application-loading/specs/tracker-loading/spec.md#requirement-loading-applications
//# The web and iOS trackers SHALL pair the waiting owl with loading text while fetching applications and remove the loader on success or failure.
it('shows the hourglass only during the initial fetch and leaves loaded rows in place on refresh', async () => {
  let finish!: (value: { data: typeof row[] }) => void;
  db.list.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  openTracker('/dashboard');
  expect(screen.getByRole('status')).toHaveTextContent('Loading applications…');
  expect(owl('waiting')).toBeNull();
  await waitFor(() => expect(owl('waiting')).toHaveClass('owl-motion'));
  expect(owl('waiting')).toHaveAttribute('aria-hidden', 'true');
  expect(owl('calm')).toBeNull();

  await act(async () => finish({ data: [row] }));
  expect(screen.getByText('Engineer')).toBeVisible();
  expect(screen.queryByText('Loading applications…')).toBeNull();
  expect(owl('waiting')).toBeNull();
  await act(async () => {
    fireEvent.focus(window);
    expect(owl('waiting')).toBeNull();
    expect(screen.getByText('Engineer')).toBeVisible();
  });
  expect(db.list).toHaveBeenCalledTimes(2);
});

//= openspec/changes/integrate-owlffer-web/specs/website-mascot/spec.md#requirement-welcome-and-empty-state
//# The website SHALL greet visitors and reserve the calm owl for a successfully loaded, empty, unfiltered tracker.
describe('Empty tracker', () => {
  it('greets only after loading, and hides the greeting when searching', async () => {
    db.list.mockResolvedValue({ data: [] });
    openTracker('/dashboard');
    expect(owl('calm')).toBeNull();
    expect(await screen.findByText('Add your first application')).toBeVisible();
    expect(owl('waiting')).toBeNull();
    expect(owl('calm')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Engineer' } });
    expect(owl('calm')).toBeNull();
  });

  it('ignores an older empty response after a newer refresh', async () => {
    let resolveFirst!: (value: { data: never[] }) => void;
    db.list.mockReturnValueOnce(new Promise(resolve => { resolveFirst = resolve; }));
    openTracker('/dashboard');
    fireEvent.focus(window);
    expect(await screen.findByText('Engineer')).toBeVisible();
    await act(async () => { resolveFirst({ data: [] }); });
    expect(screen.getByText('Engineer')).toBeVisible();
    expect(owl('calm')).toBeNull();
  });

  it('keeps filtered results distinct from an empty tracker', async () => {
    openTracker('/dashboard?status=offer');
    expect(await screen.findByText('Clear filter')).toBeVisible();
    expect(owl('calm')).toBeNull();
  });

  it('does not suggest the tracker is empty after a failed load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    db.list.mockResolvedValue({ error: new Error('offline') });
    openTracker('/dashboard');
    expect(await screen.findByText('Failed to fetch applications')).toBeVisible();
    expect(owl('calm')).toBeNull();
    expect(owl('waiting')).toBeNull();
    expect(screen.queryByText('Add your first application')).toBeNull();
  });
});

function createApplication(status = 'applied') {
  openTracker('/add-application');
  fireEvent.change(screen.getByLabelText(/Company Name/), { target: { value: row.company_name } });
  fireEvent.change(screen.getByLabelText(/Job Title/), { target: { value: row.job_title } });
  fireEvent.change(screen.getByLabelText(/Status/), { target: { value: status } });
  fireEvent.click(screen.getByText('Create Application'));
}

async function editApplication(status: string) {
  openTracker('/edit/1');
  fireEvent.change(await screen.findByLabelText(/Status/), { target: { value: status } });
  fireEvent.click(screen.getByText('Save Changes'));
}

//= openspec/changes/integrate-owlffer-web/specs/website-mascot/spec.md#requirement-save-feedback
//# The tracker SHALL acknowledge a successful new application with a wink and show a dismissible celebration only on a confirmed edit into offer status.
//= openspec/changes/integrate-owlffer-milestones/specs/transition-feedback/spec.md#requirement-web-transitions
//# The web tracker SHALL show discovery, acceptance or encouragement once for a confirmed status change to interview, accepted or rejected respectively.
describe('Application feedback', () => {
  it('briefly acknowledges a successful creation', async () => {
    vi.useFakeTimers();
    createApplication();
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(screen.getByRole('status')).toHaveTextContent('Application saved.');
    expect(owl('wink')).toBeInTheDocument();
    expect(owl('celebration')).toBeNull();
    act(() => vi.advanceTimersByTime(4000));
    expect(owl('wink')).toBeNull();
  });

  it('does not wink on a rejected application', async () => {
    db.create.mockResolvedValue({ ...row, status: 'rejected' });
    createApplication('rejected');
    await screen.findByText('Applications');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('leaves failed creations in the form without a success notice', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    db.create.mockRejectedValue(new Error('offline'));
    createApplication();
    expect(await screen.findByText(/Failed to create application/)).toBeVisible();
    expect(owl('wink')).toBeNull();
  });

  it('celebrates a confirmed transition once, even across a dashboard refresh', async () => {
    db.list.mockResolvedValue({ data: [{ ...row, status: 'offer' }] });
    await editApplication('offer');
    await screen.findByText('Applications');
    expect(screen.getByRole('status')).toHaveTextContent('You got the offer!');
    expect(db.matchStatus).toHaveBeenCalledWith('status', 'applied');
    expect(owl('celebration')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss confirmation' }));
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    expect(db.list).toHaveBeenCalledTimes(2);
    expect(owl('celebration')).toBeNull();
  });

  it.each([
    ['applied', 'interview', 'discovery', 'Interview added.'],
    ['offer', 'accepted', 'accepted', 'Offer accepted. Congratulations!'],
    ['interview', 'rejected', 'encouragement', 'Marked as rejected. On to the next opportunity.'],
  ])('acknowledges %s to %s once without the offer celebration', async (previous, status, mood, message) => {
    db.read.mockResolvedValue({ data: { ...row, status: previous } });
    db.write.mockResolvedValue({ data: { status } });
    await editApplication(status);
    await screen.findByText('Applications');
    expect(screen.getByRole('status')).toHaveTextContent(message);
    expect(owl(mood)).toBeInTheDocument();
    expect(owl('celebration')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss confirmation' }));
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    expect(owl(mood)).toBeNull();
  });

  it.each([
    ['offer', 'offer'], ['rejected', 'rejected'], ['accepted', 'accepted'],
    ['interview', 'interview'], ['applied', 'oa'],
  ])('stays quiet on %s to %s', async (previous, status) => {
    db.read.mockResolvedValue({ data: { ...row, status: previous } });
    db.write.mockResolvedValue({ data: { status } });
    await editApplication(status);
    await screen.findByText('Applications');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it.each([
    [{ data: null }, /The application changed/],
    [{ data: { status: 'applied' } }, /The application changed/],
    [{ error: new Error('offline') }, /Failed to update application/],
  ] as const)('keeps the editor open when the server cannot confirm the offer (%#)', async (result, message) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    db.write.mockResolvedValue(result);
    await editApplication('offer');
    expect(await screen.findByText(message)).toBeVisible();
    expect(owl('celebration')).toBeNull();
  });

  it.each(['interview', 'accepted', 'rejected'])('requires confirmation of %s', async status => {
    db.write.mockResolvedValue({ data: null });
    await editApplication(status);
    expect(await screen.findByText(/The application changed/)).toBeVisible();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it.each(['offer', 'interview', 'accepted', 'rejected'])('ignores %s restored from history', async notice => {
    openTracker('/dashboard', { notice });
    await screen.findByText('Applications');
    expect(screen.queryByRole('status')).toBeNull();
  });
});
