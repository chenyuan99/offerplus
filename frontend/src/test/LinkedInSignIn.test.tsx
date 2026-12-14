import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Login from '../pages/auth/Login';
import RegisterPage from '../pages/RegisterPage';
import { clearReferralReturn, readCallbackDestination, rememberReferralReturn } from '../components/auth/referralReturn';

const oauth = vi.hoisted(() => vi.fn());
vi.mock('../lib/supabase', () => ({
  supabase: { auth: {
    signInWithOAuth: oauth,
    getSession: async () => ({ data: { session: null } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
  } },
}));
vi.mock('@supabase/auth-ui-react', () => ({ Auth: () => <form aria-label="Registration" /> }));

const settings = vi.fn();
beforeEach(() => {
  vi.stubGlobal('fetch', settings);
  settings.mockImplementation(async () => Response.json({ external: { linkedin_oidc: true } }));
  oauth.mockResolvedValue({ data: { url: 'https://auth.example.invalid' }, error: null });
});

afterEach(() => {
  clearReferralReturn();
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
  expect(button).toBeDisabled();
  expect(oauth).toHaveBeenCalledWith({
    provider: 'linkedin_oidc', options: { redirectTo: window.location.origin + '/auth/callback' },
  });
  expect(readCallbackDestination()).toBe('/dashboard');
  window.history.replaceState(null, '', '/auth/callback');
  expect(readCallbackDestination()).toBe('/referrals');
  clearReferralReturn();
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
    rememberReferralReturn(destination);
    expect(readCallbackDestination()).toBe('/dashboard');
  }
});
