import type { Session } from '@supabase/supabase-js';
import { rememberMethod, forgetMethod } from '../lib/sessionMethod';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { Profile } from '../pages/Profile';
import { Dashboard } from '../pages/Dashboard';
import ProtectedRoute from '../components/auth/ProtectedRoute';

const api = vi.hoisted(() => ({
  getSession: vi.fn(), getUser: vi.fn(), signOut: vi.fn(), onAuthStateChange: vi.fn(),
  order: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn(),
}));
vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: api,
    from: (table: string) => table === 'resume_confirmations'
      ? { select: () => ({ eq: () => ({ data: [] }) }) }
      : { select: () => api },
  },
}));
vi.mock('../components/ApiKeyManager', () => ({ ApiKeyManager: () => null }));
vi.mock('../components/DocumentManager', () => ({ DocumentManager: () => null }));
vi.mock('../components/ProfileResumeSettings', () => ({ ProfileResumeSettings: () => null }));
vi.mock('../services/cooldowns', () => ({ loadCooldowns: async () => [] }));
vi.mock('../career/History', () => ({ Outcomes: () => null, Timeline: () => null }));

const ios = [
  { id: 'first', subject: 'existing', email: 'example@example.invalid', record: 'Orchid role' },
  { id: 'second', subject: 'relay', email: 'relay@privaterelay.appleid.com', record: 'Cedar role' },
];
const distinct = { id: 'third', subject: 'new', email: ios[0].email, record: '' };
const accounts = [...ios, distinct];
const rows = ios.map(({ id, record }, index) => ({
  id: index + 1, user_id: id, job_title: record, company_name: 'Fixture', status: 'applied', date_applied: '2026-01-01',
}));

function selectAccount(subject: string) {
  const account = accounts.find(item => item.subject === subject)!;
  const user = {
    id: account.id, email: account.email, user_metadata: {},
    identities: ['apple', 'google'].map(provider => ({ provider, user_id: account.id })),
  };
  api.getSession.mockResolvedValue({ data: { session: { user } } });
  api.getUser.mockResolvedValue({ data: { user } });
  api.maybeSingle.mockResolvedValue({ data: subject === 'relay' ? { id: account.id, username: 'Saved profile' } : null });
  api.order.mockResolvedValue({ data: rows.filter(row => row.user_id === account.id) });
  return user;
}

beforeEach(() => {
  vi.resetAllMocks();
  api.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } });
  api.eq.mockReturnThis();
});

function tracker() {
  return render(<MemoryRouter><ProtectedRoute><Dashboard /></ProtectedRoute></MemoryRouter>);
}

//= openspec/changes/add-apple-web-sign-in/specs/apple-web/spec.md#requirement-account-continuity
//# Web sign-in SHALL use the Supabase Apple identity and account ID, display saved names or email, explain private relay and report linked methods from identities.
it.each(ios)('reads only the saved application for the original $subject subject', async account => {
  const user = selectAccount(account.subject);
  const view = tracker();
  expect(await screen.findByText(account.record)).toBeVisible();
  expect(user.id).toBe(account.id);
  expect(api.eq).toHaveBeenCalledWith('user_id', account.id);
  expect(screen.queryByText(ios.find(item => item.id !== account.id)!.record)).toBeNull();
  view.unmount();
  render(<MemoryRouter><Profile /></MemoryRouter>);
  expect(await screen.findByText('Sign-in methods: Apple, Google')).toBeVisible();
  await waitFor(() => expect(api.eq).toHaveBeenCalledWith('id', account.id));
  if (account.subject === 'relay') {
    expect(await screen.findByText('Saved profile')).toBeVisible();
    expect(screen.getByText(account.email)).toBeVisible();
    expect(screen.getByText(/private relay forwards/)).toBeVisible();
  } else {
    expect(screen.getAllByText(account.email)).toHaveLength(2);
    expect(screen.queryByText(/private relay/)).toBeNull();
  }
});

//= openspec/changes/add-apple-web-sign-in/specs/apple-web/spec.md#requirement-tracker-isolation
//# Protected views SHALL discard state on account change and offer original-method guidance and sign-out only after a successful empty tracker read, with retry on failure.
it('unmounts the tracker on account change and ignores the previous refresh even with identical email', async () => {
  selectAccount('existing');
  tracker();
  expect(await screen.findByText(ios[0].record)).toBeVisible();
  let finish!: (result: unknown) => void;
  api.order.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  fireEvent.focus(window);
  const listener = api.onAuthStateChange.mock.calls[0][0];
  const user = selectAccount('new');
  act(() => listener('SIGNED_IN', { user }));
  expect(screen.queryByText(ios[0].record)).toBeNull();
  expect(await screen.findByText(/original sign-in method/)).toBeVisible();
  await act(async () => finish({ data: rows }));
  expect(screen.queryByText(ios[0].record)).toBeNull();
  expect(api.eq).toHaveBeenCalledWith('user_id', distinct.id);
  fireEvent.click(screen.getByText('Sign out'));
  expect(api.signOut).toHaveBeenCalledOnce();
  act(() => listener('SIGNED_OUT', null));
  expect(screen.queryByText(/original sign-in method/)).toBeNull();
});

it('offers retry on failed reads or foreign rows and onboarding only after a successful empty read', async () => {
  selectAccount('new');
  api.order.mockResolvedValueOnce({ error: {} }).mockResolvedValueOnce({ error: {} }).mockResolvedValueOnce({ data: rows });
  tracker();
  expect(await screen.findByText('Retry')).toBeVisible();
  expect(screen.queryByText('Sign out')).toBeNull();
  await act(async () => fireEvent.click(screen.getByText('Retry')));
  expect(screen.queryByText(ios[0].record)).toBeNull();
  fireEvent.click(screen.getByText('Retry'));
  expect(await screen.findByText('Add your first application')).toBeVisible();
  expect(screen.queryByText('Retry')).toBeNull();
});

//= openspec/changes/add-apple-web-sign-in/specs/apple-web/spec.md#requirement-empty-account
//# The unfiltered empty tracker SHALL show only verified current session details, omit unknown methods, and hide account guidance on pending or failed reads.
it('restores the confirmed method for a linked relay account only after a successful empty read', async () => {
  const user = selectAccount('relay');
  const session = { user, access_token: 'fixture.' + btoa(JSON.stringify({ session_id: 'current' })) + '.fixture' };
  api.getSession.mockResolvedValue({ data: { session } });
  api.order.mockResolvedValue({ data: [] });
  rememberMethod(session as unknown as Session, 'google');
  const view = tracker();
  const label = 'Signed in with Google as ' + user.email + '.';
  expect(await screen.findByText(label)).toBeVisible();
  expect(screen.queryByText(/Signed in with Apple/)).toBeNull();
  view.unmount();
  tracker();
  expect(await screen.findByText(label)).toBeVisible();
  let finish!: (result: unknown) => void;
  api.order.mockReturnValueOnce(new Promise(resolve => { finish = resolve; })).mockResolvedValueOnce({ error: {} });
  fireEvent.focus(window);
  expect(screen.queryByText(label)).toBeNull();
  expect(screen.queryByText('Sign out')).toBeNull();
  await act(async () => finish({ error: {} }));
  expect(await screen.findByText('Retry')).toBeVisible();
  expect(screen.queryByText(label)).toBeNull();
  expect(screen.queryByText('Sign out')).toBeNull();
  fireEvent.click(screen.getByText('Retry'));
  expect(await screen.findByText(label)).toBeVisible();
  const listener = api.onAuthStateChange.mock.calls[1][0];
  const other = selectAccount('new');
  act(() => listener('SIGNED_IN', { user: other }));
  expect(screen.queryByText(label)).toBeNull();
  expect(await screen.findByText('Signed in as ' + other.email + '.')).toBeVisible();
  expect(screen.queryByText(/Signed in with/)).toBeNull();
  forgetMethod();
});

it('never infers the active method from a relay address, primary provider or linked identities', async () => {
  const user = { ...selectAccount('relay'), app_metadata: { provider: 'apple', providers: ['apple', 'google'] } };
  const session = { user, access_token: 'fixture.' + btoa(JSON.stringify({ session_id: 'latest' })) + '.fixture' };
  rememberMethod({ ...session, access_token: 'fixture.' + btoa(JSON.stringify({ session_id: 'older' })) + '.fixture' } as unknown as Session, 'apple');
  api.getSession.mockResolvedValue({ data: { session } });
  api.getUser.mockResolvedValue({ data: { user } });
  api.order.mockResolvedValue({ data: [] });
  tracker();
  expect(await screen.findByText('Signed in as ' + user.email + '.')).toBeVisible();
  expect(screen.queryByText(/Signed in with/)).toBeNull();
  expect(screen.getByText('Sign out')).toBeEnabled();
  forgetMethod();
});

it('offers guidance without an invented identity when account metadata is missing', async () => {
  selectAccount('new');
  api.getUser.mockResolvedValue({ data: { user: { id: distinct.id } } });
  tracker();
  expect(await screen.findByText('Sign out')).toBeEnabled();
  expect(screen.queryByText(/Signed in/)).toBeNull();
  expect(screen.queryByText(/undefined|null/)).toBeNull();
});
