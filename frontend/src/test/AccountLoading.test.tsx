import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../App';
import { OwlfferLoadingBoundary } from '../components/OwlfferLoader';
import Callback from '../pages/auth/Callback';
import { Profile } from '../pages/Profile';

const auth = vi.hoisted(() => ({
  getSession: vi.fn(),
  setSession: vi.fn(),
  onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
}));
vi.mock('../components/auth/LinkedInSignIn', () => ({ LinkedInSignIn: () => null }));
vi.mock('../lib/supabase', () => ({ supabase: { auth } }));
vi.mock('../components/Navbar', () => ({ Navbar: () => null }));
vi.mock('../components/Footer', () => ({ Footer: () => null }));
vi.mock('@vercel/analytics/react', () => ({ Analytics: () => null }));
vi.mock('@vercel/speed-insights/react', () => ({ SpeedInsights: () => null }));
vi.mock('../components/ApiKeyManager', () => ({ ApiKeyManager: () => null }));
vi.mock('../components/DocumentManager', () => ({ DocumentManager: () => null }));
vi.mock('../components/ProfileResumeSettings', () => ({ ProfileResumeSettings: () => null }));

beforeEach(() => {
  vi.useFakeTimers();
  auth.getSession.mockResolvedValue({ data: { session: null } });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

function slowResponse(value: unknown) {
  return new Promise(resolve => setTimeout(() => resolve(value), 300));
}

async function advance(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
}

async function checkLoader(message: string, mood: string) {
  const status = screen.getByRole('status');
  expect(status).toHaveTextContent(message);
  expect(status.querySelector('[data-owlffer]')).toBeNull();
  await advance(250);
  const pose = status.querySelector('[data-owlffer]');
  expect(pose).toHaveAttribute('data-owlffer', mood);
  expect(pose).toHaveClass('owl-motion');
  await advance(50);
  expect(status).not.toBeInTheDocument();
}

//= openspec/changes/animate-account-loading/specs/account-loading/spec.md#requirement-public-startup
//# The public route guard SHALL show loading text immediately and a delayed hello pose during session lookup.
it('greets a visitor during a slow public session check', async () => {
  window.history.replaceState(null, '', '/login');
  auth.getSession.mockReturnValueOnce(slowResponse({ data: { session: null } }));
  render(<OwlfferLoadingBoundary><App /></OwlfferLoadingBoundary>);
  await checkLoader('Loading OfferPlus…', 'hello');
  expect(screen.getByRole('heading', { name: 'Sign in to your account' })).toBeVisible();
  expect(document.querySelector('[data-owlffer="hello"]')).not.toHaveClass('owl-motion');
});

//= openspec/changes/animate-account-loading/specs/account-loading/spec.md#requirement-sign-in-status
//# Protected route checks and sign-in callbacks SHALL show a waiting loader with step-specific text until completion.
it('keeps the profile hidden and preserves the return path on redirect', async () => {
  window.history.replaceState(null, '', '/profile?section=resume');
  auth.getSession.mockReturnValueOnce(slowResponse({ data: { session: null } }));
  render(<OwlfferLoadingBoundary><App /></OwlfferLoadingBoundary>);
  expect(screen.queryByText('My Profile')).toBeNull();
  await checkLoader('Checking authentication…', 'waiting');
  expect(window.location.pathname).toBe('/login');
  expect(new URLSearchParams(window.location.search).get('redirectTo')).toBe('/profile?section=resume');
  expect(screen.queryByText('My Profile')).toBeNull();
});

it('replaces the callback status with the authentication error', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  window.history.replaceState(null, '', '/auth/callback?mail=request&code=synthetic');
  vi.stubGlobal('navigator', { ...navigator, locks: { request: (_: string, work: () => void) => work() } });
  auth.getSession.mockReturnValueOnce(slowResponse({ data: { session: null } }));
  render(<MemoryRouter><Callback /></MemoryRouter>);
  await checkLoader('Signing you in…', 'waiting');
  expect(screen.getByRole('alert')).toHaveTextContent('no longer valid');
  expect(auth.setSession).not.toHaveBeenCalled();
});

//= openspec/changes/animate-account-loading/specs/account-loading/spec.md#requirement-profile-startup
//# The profile SHALL show a delayed curious pose with loading text until the initial session resolves.
it('removes the curious pose as soon as the profile is ready', async () => {
  auth.getSession.mockReturnValueOnce(slowResponse({ data: { session: { user: { id: 'example' } } } }));
  render(<MemoryRouter><Profile /></MemoryRouter>);
  await checkLoader('Loading your profile…', 'curious');
  expect(screen.getByRole('heading', { name: 'My Profile' })).toBeVisible();
});

it('falls back to the protected dashboard for a destination absent from this build', async () => {
  window.history.replaceState(null, '', '/unavailable-return-path');
  render(<App />);
  await advance(1);
  expect(window.location.pathname).toBe('/login');
  expect(new URLSearchParams(window.location.search).get('redirectTo')).toBe('/dashboard');
});
