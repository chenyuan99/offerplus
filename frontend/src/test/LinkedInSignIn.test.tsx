import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Login from '../pages/auth/Login';
import RegisterPage from '../pages/RegisterPage';
import { clearSignInReturn, readCallbackDestination, rememberSignInReturn } from '../components/auth/signInReturn';

import { readAttempt, discardAttempt } from '../lib/signInAttempt';
const oauth = vi.hoisted(() => vi.fn());
vi.mock('@supabase/supabase-js', async importOriginal => ({
  ...await importOriginal<typeof import('@supabase/supabase-js')>(),
  createClient: () => ({ auth: { signInWithOAuth: oauth, dispose: vi.fn() } }),
}));
vi.mock('../lib/supabase', () => ({
  supabase: { auth: {
    signInWithOAuth: oauth,
    getSession: async () => ({ data: { session: null } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
  } },
}));

const settings = vi.fn();
beforeEach(() => {
  vi.stubGlobal('fetch', settings);
  settings.mockImplementation(async () => Response.json({ external: { linkedin_oidc: true } }));
  oauth.mockImplementation(() => new Promise(() => {}));
});

afterEach(() => {
  discardAttempt();
  clearSignInReturn();
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

//= openspec/changes/add-linkedin-login/specs/linkedin-login/spec.md#requirement-linkedin-sign-in
//# Login and registration SHALL support LinkedIn through Supabase OpenID Connect.
it.each([Login, RegisterPage])('starts LinkedIn OIDC from %s only after a click', async Page => {
  render(<MemoryRouter initialEntries={['/login?redirectTo=%2Freferrals']}><Page /></MemoryRouter>);
  const button = await screen.findByRole('button', { name: 'Continue with LinkedIn' });
  expect(oauth).not.toHaveBeenCalled();
  expect(settings.mock.calls[0][0].pathname).toBe('/auth/v1/settings');
  expect(settings.mock.calls[0][1].credentials).toBe('omit');
  fireEvent.click(button);
  expect(button).toHaveAttribute('aria-disabled', 'true');
  expect(button).toHaveFocus();
  expect(oauth).toHaveBeenCalledWith({
    provider: 'linkedin_oidc', options: { redirectTo: window.location.origin + '/auth/callback?attempt=' + readAttempt()?.id, skipBrowserRedirect: true },
  });
  expect(readCallbackDestination()).toBe('/dashboard');
  window.history.replaceState(null, '', '/auth/callback');
  expect(readCallbackDestination(readAttempt()?.id)).toBe('/referrals');
  clearSignInReturn();
  expect(readCallbackDestination()).toBe('/dashboard');
});

it('keeps the other methods available when only legacy LinkedIn is configured', async () => {
  settings.mockResolvedValue(Response.json({ external: { linkedin: true, linkedin_oidc: false } }));
  await act(async () => { render(<MemoryRouter><Login /></MemoryRouter>); });
  expect(screen.queryByText('Continue with LinkedIn')).toBeNull();
  expect(screen.getByText('Send magic link')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Sign in with GitHub' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeEnabled();
});

it('allows retry after an OAuth error without leaking diagnostics or retaining a redirect', async () => {
  oauth.mockRejectedValueOnce(new Error('synthetic diagnostic'));
  render(<MemoryRouter initialEntries={['/login?redirectTo=%2Freferrals']}><Login /></MemoryRouter>);
  const button = await screen.findByText('Continue with LinkedIn');
  fireEvent.click(button);
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not start LinkedIn sign-in');
  expect(screen.queryByText(/synthetic diagnostic/)).toBeNull();
  expect(button).toBeEnabled();
  window.history.replaceState(null, '', '/auth/callback');
  expect(readCallbackDestination()).toBe('/dashboard');
});

it('never forwards an arbitrary destination', () => {
  window.history.replaceState(null, '', '/auth/callback');
  for (const destination of ['//example.invalid', '/referrals?next=other', '/referrals#external', null]) {
    rememberSignInReturn(destination);
    expect(readCallbackDestination()).toBe('/dashboard');
  }
});

//= openspec/changes/improve-jobgpt-workspace/specs/jobgpt-workspace/spec.md#requirement-sign-in-return
//# Provider sign-in SHALL return to a requested JobGPT or referral page using a fixed list of destinations, validated identifiers and a short-lived tab-local record.
it.each(['Google', 'GitHub'])('returns to the requested page after %s sign-in', async provider => {
  await act(async () => {
    render(<MemoryRouter initialEntries={['/login?redirectTo=%2Fjobgpt%3FapplicationId%3D42']}><Login /></MemoryRouter>);
  });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Sign in with ' + provider })); });
  window.history.replaceState(null, '', '/auth/callback');
  expect(readCallbackDestination(readAttempt()?.id)).toBe('/jobgpt?applicationId=42');
});

it('clears the destination and reports when Google sign-in cannot start', async () => {
  oauth.mockResolvedValue({ data: null, error: new Error('synthetic diagnostic') });
  await act(async () => {
    render(<MemoryRouter initialEntries={['/login?redirectTo=%2Fjobgpt']}><Login /></MemoryRouter>);
  });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not start sign-in');
  expect(screen.queryByText(/synthetic diagnostic/)).toBeNull();
  window.history.replaceState(null, '', '/auth/callback');
  expect(readCallbackDestination()).toBe('/dashboard');
});

it('keeps only validated JobGPT identifiers and expires them', () => {
  window.history.replaceState(null, '', '/auth/callback');
  const id = '11111111-1111-4111-8111-111111111111';
  for (const [requested, expected] of [
    ['/jobgpt', '/jobgpt'],
    [`/jobgpt?savedJobId=${id}&versionId=${id}`, `/jobgpt?savedJobId=${id}&versionId=${id}`],
    ['/jobgpt?applicationId=42%26x&next=//example.invalid', '/jobgpt'],
    ['/jobgpt/../profile', '/dashboard'],
    ['https://example.invalid/jobgpt', '/dashboard'],
    ['//example.invalid/jobgpt', '/dashboard'],
  ]) {
    rememberSignInReturn(requested);
    expect(readCallbackDestination()).toBe(expected);
  }
  rememberSignInReturn('/jobgpt');
  const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 11 * 60 * 1000);
  expect(readCallbackDestination()).toBe('/dashboard');
  now.mockRestore();
});
