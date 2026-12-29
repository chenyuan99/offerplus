import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Login from '../pages/auth/Login';
import RegisterPage from '../pages/RegisterPage';
import { authService } from '../services/authService';
import { accountChanged, beginAttempt, callbackStorage, guardedCommit } from '../lib/signInAttempt';
import { completeProvider } from '../components/auth/completeProvider';
import { rememberSignInReturn } from '../components/auth/signInReturn';

const api = vi.hoisted(() => ({
  exchangeCodeForSession: vi.fn(), setSession: vi.fn(), getSession: vi.fn(), dispose: vi.fn(),
  onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
}));
vi.mock('../lib/supabase', () => ({ supabase: { auth: api } }));
vi.mock('@supabase/supabase-js', async importOriginal => ({
  ...await importOriginal<typeof import('@supabase/supabase-js')>(),
  createClient: () => ({ auth: api }),
}));

function settings(apple: unknown) {
  vi.stubGlobal('fetch', async () => Response.json({ external: { apple, linkedin_oidc: true } }));
}
beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_APPLE_WEB', 'true');
  settings(true);
  api.getSession.mockResolvedValue({ data: { session: null } });
  const user = { id: 'one', identities: [{ provider: 'apple', user_id: 'one' }] };
  api.exchangeCodeForSession.mockResolvedValue({ data: { user, session: { user } } });
  api.setSession.mockResolvedValue({ data: { user } });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  sessionStorage.clear();
  localStorage.clear();
  history.replaceState(null, '', '/');
});

for (const Page of [Login, RegisterPage]) {
  const show = () => render(<MemoryRouter initialEntries={['/login?redirectTo=%2Freferrals']}><Page /></MemoryRouter>);

  //= openspec/changes/add-apple-web-sign-in/specs/apple-web/spec.md#requirement-provider-availability
  //# Both web entry screens SHALL offer Apple first only when rollout and Supabase Apple availability are enabled.
  it.each([['false', true], ['', true], ['true', false], ['true', 'true']])(
    Page.name + ' keeps alternatives with rollout %s and provider %s', async (flag, available) => {
      vi.stubEnv('NEXT_PUBLIC_APPLE_WEB', String(flag));
      settings(available);
      show();
      expect(await screen.findByText('Continue with LinkedIn')).toBeEnabled();
      expect(screen.queryByText('Continue with Apple')).toBeNull();
      expect(Page === Login ? screen.getByText('Send magic link') : screen.getByRole('form')).toBeVisible();
    });

  //= openspec/changes/add-apple-web-sign-in/specs/apple-web/spec.md#requirement-attempt-recovery
  //# Each screen SHALL start one Apple attempt, restore focus silently on cancellation and announce a single recoverable error on failure or timeout.
  //= openspec/changes/add-apple-web-sign-in/specs/apple-web/spec.md#requirement-accessible-entry
  //# Apple controls SHALL provide keyboard activation, visible focus and readable matching provider targets in both themes at 200% zoom.
  it(Page.name + ' starts once, restores focus on back and recovers after timeout', async () => {
    const start = vi.spyOn(authService, 'startProvider').mockResolvedValue(undefined);
    show();
    const button = await screen.findByRole('button', { name: 'Continue with Apple' });
    const other = screen.getByText('Continue with LinkedIn');
    expect(button.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(button).toHaveClass('provider-button', 'focus-visible:outline-2');
    expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    vi.useFakeTimers();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(start).toHaveBeenCalledOnce();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(other).toBeDisabled();
    fireEvent(window, Object.assign(new Event('pageshow'), { persisted: true }));
    expect(button).toHaveFocus();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(sessionStorage).toHaveLength(0);
    fireEvent.click(button);
    act(() => vi.advanceTimersByTime(30_000));
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(button).toBeEnabled();
    expect(other).toBeEnabled();
    expect(sessionStorage).toHaveLength(0);
  });

  it(Page.name + ' catches provider failure without displaying diagnostics', async () => {
    vi.spyOn(authService, 'startProvider').mockRejectedValue(new Error('diagnostic'));
    show();
    const button = await screen.findByText('Continue with Apple');
    fireEvent.click(button);
    expect(await screen.findByRole('alert')).toHaveTextContent('Try again');
    expect(screen.queryByText(/diagnostic/)).toBeNull();
    expect(button).toHaveFocus();
    expect(sessionStorage).toHaveLength(0);
  });
}

function callback(destination: string | null = '/referrals', params = 'code=fixture') {
  history.replaceState(null, '', '/auth/apple');
  const attempt = beginAttempt(true);
  rememberSignInReturn(destination, attempt.id);
  sessionStorage.setItem('offerplus.provider.pkce', '{}');
  const url = new URL(location.href + '?attempt=' + attempt.id + '&' + params);
  return () => completeProvider(url, new AbortController().signal);
}

//= openspec/changes/add-apple-web-sign-in/specs/apple-web/spec.md#requirement-callback-integrity
//# Apple callbacks SHALL consume one current tab-bound attempt and return through validated JobGPT or referral routes with dashboard fallback.
it.each(['/referrals', '/jobgpt', '/jobgpt?applicationId=42&prepare=1',
  '/jobgpt?savedJobId=11111111-1111-4111-8111-111111111111&versionId=22222222-2222-4222-8222-222222222222',
])('consumes %s once in this tab', async destination => {
  const finish = callback(destination);
  expect(await finish()).toEqual({ path: destination });
  expect(await finish()).toEqual({ path: '/dashboard' });
  expect(api.setSession).toHaveBeenCalledOnce();
  expect(sessionStorage).toHaveLength(0);
});

it.each([null, '/jobgpt#next', '/jobgpt?prepare=1#fragment', '/referrals?next=x',
  '/onboarding?next=//example.invalid', '//example.invalid', 'https://example.invalid',
])('uses dashboard onboarding for %s', async destination => {
  expect(await callback(destination)()).toEqual({ path: '/dashboard' });
  expect(api.setSession).toHaveBeenCalledOnce();
});

it('rejects a missing tab, sign-out, old attempt, expired attempt, rollback and fragment', async () => {
  const missing = callback();
  sessionStorage.clear();
  await missing();
  const signedOut = callback();
  accountChanged();
  await signedOut();
  const stale = callback();
  beginAttempt(false);
  await stale();
  const expired = callback();
  vi.useFakeTimers();
  vi.advanceTimersByTime(601_000);
  expect((await expired()).status).toBe('failed');
  await callback(null, 'code=fixture#next=/profile')();
  const disabled = callback();
  vi.stubEnv('NEXT_PUBLIC_APPLE_WEB', 'false');
  await disabled();
  expect(api.exchangeCodeForSession).not.toHaveBeenCalled();
  expect(sessionStorage).toHaveLength(0);
});

it('cancels silently on registration, returns a fixed provider failure and clears intent', async () => {
  expect(await callback('/referrals', 'error=access_denied')()).toEqual({
    path: '/register?redirectTo=%2Freferrals', method: 'apple', status: 'cancelled',
  });
  expect(await callback(null, 'error=server_error')()).toEqual({ path: '/register', method: 'apple', status: 'failed' });
  expect(api.exchangeCodeForSession).not.toHaveBeenCalled();
  expect(sessionStorage).toHaveLength(0);
});

it('rejects an exchange with an identity for another account or provider', async () => {
  for (const identity of [{ provider: 'apple', user_id: 'two' }, { provider: 'google', user_id: 'one' }]) {
    const user = { id: 'one', identities: [identity] };
    api.exchangeCodeForSession.mockResolvedValueOnce({ data: { user, session: { user } } });
    expect((await callback()()).status).toBe('failed');
  }
  expect(api.setSession).not.toHaveBeenCalled();
});

it('guards late exchange and final storage writes across account changes', async () => {
  api.exchangeCodeForSession.mockImplementationOnce(() => {
    accountChanged();
    const user = { id: 'one', identities: [{ provider: 'apple', user_id: 'one' }] };
    return { data: { user, session: { user } } };
  });
  await callback()();
  expect(api.setSession).not.toHaveBeenCalled();
  localStorage.setItem('session', 'new');
  await expect(guardedCommit(() => true, async () => callbackStorage.setItem('session', 'old'))).rejects.toThrow();
  await expect(guardedCommit(() => false, async () => callbackStorage.setItem('other', 'old'))).rejects.toThrow();
  expect(localStorage.getItem('session')).toBe('new');
  expect(localStorage.getItem('other')).toBeNull();
});

it('drops invalid, expired and unrelated return records without dropping a valid session', async () => {
  for (const data of [
    { path: '/jobgpt', expires: 'invalid' },
    { path: '/referrals', expires: Date.now() - 1 },
    { path: '/referrals', attempt: 'other' },
    { path: '/jobgpt#next' },
  ]) {
    const finish = callback();
    const key = 'offerplus.signInReturn';
    const saved = JSON.parse(sessionStorage.getItem(key)!);
    sessionStorage.setItem(key, JSON.stringify({ ...saved, ...data }));
    expect(await finish()).toEqual({ path: '/dashboard' });
    expect(sessionStorage).toHaveLength(0);
  }
  expect(api.setSession).toHaveBeenCalledTimes(4);
});

it('times out during callback exchange and ignores a late result', async () => {
  vi.useFakeTimers();
  let release!: () => void;
  api.exchangeCodeForSession.mockImplementationOnce(async () => {
    await new Promise<void>(resolve => { release = resolve; });
    const user = { id: 'one', identities: [{ provider: 'apple', user_id: 'one' }] };
    return { data: { user, session: { user } } };
  });
  const pending = callback()();
  await vi.advanceTimersByTimeAsync(30_000);
  expect((await pending).status).toBe('failed');
  release();
  await vi.advanceTimersByTimeAsync(1);
  expect(api.setSession).not.toHaveBeenCalled();
  expect(sessionStorage).toHaveLength(0);
});

//= openspec/changes/add-apple-web-sign-in/specs/apple-web/spec.md#requirement-shared-attempt
//# Each entry screen SHALL accept one active provider or email submission, keep focus and progress on its control, and release all choices on recovery.
for (const Page of [Login, RegisterPage]) {
  it.each(['apple', 'linkedin_oidc', 'github', 'google', 'email'])(
    Page.name + ' serializes submissions starting with %s through timeout and retry',
    async method => {
      const start = vi.spyOn(authService, 'startProvider').mockResolvedValue(undefined);
      const magic = vi.spyOn(authService, 'signInWithMagicLink').mockReturnValue(new Promise(() => {}));
      const signup = vi.spyOn(authService, 'submitPassword').mockReturnValue(new Promise(() => {}));
      const { container } = render(<MemoryRouter><Page /></MemoryRouter>);
      await screen.findByText('Continue with Apple');
      await screen.findByText('Continue with LinkedIn');
      const form = container.querySelector('form')!;
      const buttons = [...container.querySelectorAll<HTMLButtonElement>('button[data-method]')];
      const chosen = buttons.find(b => b.dataset.method === method)!;
      expect(buttons).toHaveLength(5);
      const count = () => start.mock.calls.length + magic.mock.calls.length + signup.mock.calls.length;
      fireEvent.change(form.querySelector('input[type=email]')!, { target: { value: 'fixture@example.invalid' } });
      if (Page === RegisterPage) fireEvent.change(form.querySelector('input[type=password]')!, { target: { value: crypto.randomUUID() } });
      vi.useFakeTimers();
      act(() => {
        fireEvent.click(chosen);
        fireEvent.submit(form);
        for (const button of buttons) fireEvent.click(button);
        fireEvent.submit(form);
      });
      expect(count()).toBe(1);
      expect(chosen).toHaveFocus();
      expect(chosen).toHaveAttribute('aria-disabled', 'true');
      expect(chosen).toHaveAttribute('aria-busy', 'true');
      expect(container.querySelectorAll('[aria-busy=true]')).toHaveLength(1);
      expect(container.querySelector('[aria-live=polite]')).not.toBeEmptyDOMElement();
      for (const button of buttons) if (button !== chosen) expect(button).toBeDisabled();
      for (const field of form.querySelectorAll('input')) expect(field).toBeDisabled();
      act(() => vi.advanceTimersByTime(30_000));
      expect(screen.getAllByRole('alert')).toHaveLength(1);
      expect(chosen).toHaveFocus();
      for (const button of buttons) expect(button).toBeEnabled();
      const retry = buttons.find(b => (b.dataset.method === 'email') !== (method === 'email'))!;
      fireEvent.click(retry);
      fireEvent.click(retry);
      fireEvent.submit(form);
      expect(retry).toHaveFocus();
      expect(count()).toBe(2);
    },
  );
}

it('ignores a delayed email error when another provider has started', async () => {
  let reject!: () => void;
  vi.spyOn(authService, 'signInWithMagicLink').mockImplementationOnce(() =>
    new Promise((_resolve, fail) => { reject = () => fail(new Error('late')); }));
  vi.spyOn(authService, 'startProvider').mockResolvedValue(undefined);
  render(<MemoryRouter><Login /></MemoryRouter>);
  const apple = await screen.findByText('Continue with Apple');
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'fixture@example.invalid' } });
  vi.useFakeTimers();
  fireEvent.click(screen.getByText('Send magic link'));
  act(() => vi.advanceTimersByTime(30_000));
  fireEvent.click(apple);
  await act(async () => reject());
  expect(apple).toHaveAttribute('aria-busy', 'true');
  expect(apple).toHaveFocus();
  expect(screen.queryByRole('alert')).toBeNull();
});

//= openspec/changes/add-apple-web-sign-in/specs/apple-web/spec.md#requirement-stale-completion
//# Late or mismatched completions SHALL neither replace the current identity nor consume a newer attempt.
it('preserves the newer verifier and return on mismatched, replayed and delayed callbacks', async () => {
  const older = callback('/referrals');
  const newer = callback('/jobgpt?prepare=1');
  expect(await older()).toEqual({ path: '/dashboard' });
  expect(api.exchangeCodeForSession).not.toHaveBeenCalled();
  expect(await newer()).toEqual({ path: '/jobgpt?prepare=1' });
  expect(api.setSession).toHaveBeenCalledOnce();

  let late!: () => void;
  api.exchangeCodeForSession.mockImplementationOnce(async () => {
    await new Promise<void>(resolve => { late = resolve; });
    const user = { id: 'one', identities: [{ provider: 'apple', user_id: 'one' }] };
    return { data: { user, session: { user } } };
  });
  const inFlight = callback();
  const result = inFlight();
  await vi.waitFor(() => expect(late).toBeDefined());
  expect(await inFlight()).toEqual({ path: '/dashboard' });
  const current = callback('/jobgpt');
  late();
  await result;
  expect(api.setSession).toHaveBeenCalledOnce();
  expect(await current()).toEqual({ path: '/jobgpt' });
  expect(api.setSession).toHaveBeenCalledTimes(2);
});

it('keeps password login and password recovery inside the registration lock', async () => {
  const password = vi.spyOn(authService, 'submitPassword').mockReturnValue(new Promise(() => {}));
  const reset = vi.spyOn(authService, 'resetPassword').mockReturnValue(new Promise(() => {}));
  render(<MemoryRouter><RegisterPage /></MemoryRouter>);
  const apple = await screen.findByText('Continue with Apple');
  fireEvent.click(screen.getByText('Sign in with a password'));
  const form = screen.getByRole('form');
  vi.useFakeTimers();
  fireEvent.submit(form);
  fireEvent.click(apple);
  fireEvent.submit(form);
  expect(password).toHaveBeenCalledOnce();
  expect(apple).toBeDisabled();
  act(() => vi.advanceTimersByTime(30_000));
  fireEvent.click(screen.getByText('Forgot your password?'));
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect(reset).toHaveBeenCalledOnce();
  expect(apple).toBeDisabled();
});

it('keeps password mode on provider cancellation without retaining the fields', async () => {
  history.replaceState(null, '', '/auth/callback');
  const attempt = beginAttempt(true, 'google', 'sign_in');
  sessionStorage.setItem('offerplus.provider.pkce', '{}');
  const url = new URL(location.href + '?attempt=' + attempt.id + '&error=access_denied');
  const state = await completeProvider(url, new AbortController().signal);
  expect(state).toEqual({ path: '/register', method: 'google', status: 'cancelled', formView: 'sign_in' });
  render(<MemoryRouter initialEntries={[{ pathname: state.path, state }]}><RegisterPage /></MemoryRouter>);
  expect(screen.getByLabelText('Password')).toHaveValue('');
  expect(screen.getByText('Forgot your password?')).toBeVisible();
  await screen.findByText('Continue with LinkedIn');
  expect(screen.getByRole('button', { name: 'Sign in with Google' })).toHaveFocus();
});

it('explains signup failure without exposing service details or account existence', async () => {
  vi.spyOn(authService, 'submitPassword').mockRejectedValue(new Error('Address already registered'));
  render(<MemoryRouter><RegisterPage /></MemoryRouter>);
  fireEvent.submit(screen.getByRole('form'));
  expect(await screen.findByRole('alert')).toHaveTextContent('try a longer password');
  expect(screen.getByRole('alert')).toHaveTextContent('original sign-in method');
  expect(screen.queryByText(/already registered/)).toBeNull();
});

it('persists only the selected view and attempt metadata when leaving a filled form', async () => {
  vi.spyOn(authService, 'startProvider').mockResolvedValue(undefined);
  render(<MemoryRouter><RegisterPage /></MemoryRouter>);
  await screen.findByText('Continue with LinkedIn');
  fireEvent.click(screen.getByText('Sign in with a password'));
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'fixture@example.invalid' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: crypto.randomUUID() } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }));
  const stored = JSON.parse(sessionStorage.getItem('offerplus.providerAttempt')!);
  expect(Object.keys(stored).sort()).toEqual(['entry', 'expires', 'formView', 'generation', 'id', 'provider']);
  expect(stored.formView).toBe('sign_in');
  expect(stored.provider).toBe('google');
  expect(stored.entry).toBe('/register');
  expect(stored.generation).toBe(localStorage.getItem('offerplus.authGeneration'));
  expect(stored.id).toMatch(/^[a-f0-9-]{36}$/);
  expect(stored.expires).toBeGreaterThan(Date.now());
});
