import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { OwlfferLoadingBoundary } from '../components/OwlfferLoader';
import { ResumeSemantic } from '../components/ResumeSemantic';
import { EditApplication } from '../pages/EditApplication';
import { SavedJobs } from '../pages/Extension';
import { JobGPT } from '../pages/JobGPT';
import { ResumeGPT } from '../pages/ResumeGPT';

const { auth, request } = vi.hoisted(() => ({
  auth: { loading: true, user: null },
  request: vi.fn(),
}));
vi.mock('../hooks/useAuth', () => ({ useAuth: () => auth }));
vi.mock('../lib/supabase', () => ({
  supabase: {
    from: () => ({ select: () => ({ order: request, eq: () => ({ single: request }) }) }),
    functions: { invoke: request },
  },
}));

beforeEach(() => {
  vi.useFakeTimers();
  auth.loading = true;
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  request.mockReset();
});

function pendingRequest() {
  let finish!: (value: unknown) => void;
  request.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  return (response: unknown) => act(async () => { finish(response); });
}

function expectDelayedPose(label: string, mood: string, size = 64) {
  const status = screen.getByText(label).closest('output');
  expect(status).toBeVisible();
  expect(document.querySelector('[data-owlffer]')).toBeNull();
  act(() => { vi.advanceTimersByTime(250); });
  expect(status?.querySelector(`[data-owlffer="${mood}"]`)).toHaveAttribute('width', String(size));
}

function expectFinished(label: string) {
  expect(screen.queryByText(label)).toBeNull();
  expect(document.querySelector('[data-owlffer]')).toBeNull();
}

//= openspec/changes/animate-workspace-loading/specs/workspace-loading/spec.md#requirement-workspace-startup
//# JobGPT and ResumeGPT SHALL show a loading label immediately and the curious owl after 250 ms while opening.
it.each([
  { Page: JobGPT, label: 'Loading JobGPT…', prompt: 'Sign in to use JobGPT.' },
  { Page: ResumeGPT, label: 'Loading resume workspace…', prompt: 'Sign in to use ResumeGPT.' },
])('clears $label as soon as access resolves', ({ Page, label, prompt }) => {
  const { rerender } = render(<Page />);
  expectDelayedPose(label, 'curious');
  auth.loading = false;
  rerender(<Page />);
  expectFinished(label);
  expect(screen.getByText(prompt)).toBeVisible();
  expect(request).not.toHaveBeenCalled();
});

//= openspec/changes/animate-workspace-loading/specs/workspace-loading/spec.md#requirement-semantic-comparison
//# An explicitly requested semantic comparison SHALL show a small delayed curious owl with its progress text only while pending.
it('keeps the comparison action disabled until the inline status gives way to the result', async () => {
  const complete = pendingRequest();
  const label = 'Calculating semantic similarity.';
  render(<ResumeSemantic resumeText="Example" jobDescription="Engineer" />);
  expectFinished(label);
  expect(request).not.toHaveBeenCalled();
  const button = screen.getByRole('button', { name: 'Send texts and compare meaning' });
  fireEvent.click(button);
  expectDelayedPose(label, 'curious', 32);
  expect(button).toBeDisabled();
  await complete({ data: { score: 0.75, model: 'example' } });
  expectFinished(label);
  expect(screen.getByText('0.750')).toBeVisible();
  expect(button).toBeEnabled();
});

//= openspec/changes/animate-workspace-loading/specs/workspace-loading/spec.md#requirement-record-loading
//# Saved jobs and the application editor SHALL pair an immediate label with a delayed waiting owl during the initial fetch and remove both on success or failure.
it.each([100, 300])('avoids a second animation when an empty list arrives after %i ms', async elapsed => {
  const complete = pendingRequest();
  render(<MemoryRouter><OwlfferLoadingBoundary><SavedJobs /></OwlfferLoadingBoundary></MemoryRouter>);
  act(() => { vi.advanceTimersByTime(elapsed); });
  const waiting = document.querySelector('[data-owlffer="waiting"]');
  expect(Boolean(waiting)).toBe(elapsed >= 250);
  await complete({ data: [] });
  expect(screen.queryByText('Loading saved jobs…')).toBeNull();
  expect(document.querySelector('[data-owlffer="waiting"]')).toBeNull();
  const calm = document.querySelector('[data-owlffer="calm"]');
  expect(calm).toBeVisible();
  expect(calm?.classList.contains('owl-motion')).toBe(elapsed < 250);
});

it('leaves saved jobs visible during a background refresh', async () => {
  const complete = pendingRequest();
  const label = 'Loading saved jobs…';
  render(<MemoryRouter><SavedJobs /></MemoryRouter>);
  expectDelayedPose(label, 'waiting');
  await complete({ data: [{ id: '1', job_title: 'Engineer', job_url: 'https://example.test/job' }] });
  expectFinished(label);

  const refresh = pendingRequest();
  fireEvent.focus(window);
  act(() => { vi.advanceTimersByTime(500); });
  expect(request).toHaveBeenCalledTimes(2);
  expect(screen.getByText(/Engineer/)).toBeVisible();
  expectFinished(label);
  await refresh({ error: { message: 'offline' } });
  expect(screen.getByRole('alert')).toBeVisible();
  expectFinished(label);
});

it('stops waiting when the application fetch fails and leaves saving disabled', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const complete = pendingRequest();
  const label = 'Loading application…';
  render(<MemoryRouter initialEntries={['/edit/1']}>
    <Routes><Route path="/edit/:id" element={<EditApplication />} /></Routes>
  </MemoryRouter>);
  expectDelayedPose(label, 'waiting');
  await complete({ error: { message: 'offline' } });
  expectFinished(label);
  expect(screen.getByText('Failed to load application')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Save Changes' })).toBeDisabled();
});
