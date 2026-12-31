import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useAuthState } from '../hooks/useAuthState';
import { useAuth } from '../hooks/useAuth';
import { authService } from '../services/authService';
import { McpDocs } from '../pages/McpDocs';

const auth = vi.hoisted(() => ({
  getUser: vi.fn(), getSession: vi.fn(), onAuthStateChange: vi.fn(), signInWithPassword: vi.fn(),
  signUp: vi.fn(), signOut: vi.fn(), signInWithOAuth: vi.fn(), updateUser: vi.fn(), verifyOtp: vi.fn(),
}));
const request = vi.hoisted(() => vi.fn());
vi.mock('../services/mailAuth', () => ({ requestMail: request }));
vi.mock('../lib/supabase', () => ({ supabase: { auth } }));

const user = { id: 'reader', email: 'reader@example.test' };
const session = { user, access_token: 'sample-session', expires_at: 2_000_000_000 };
const success = { data: { user, session }, error: null };
const unsubscribe = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  auth.getUser.mockResolvedValue({ data: { user: null } });
  auth.getSession.mockResolvedValue({ data: { session: null } });
  auth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe } } });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('updates both session consumers on sign-in and sign-out and releases subscriptions', async () => {
  const { result, unmount } = renderHook(() => ({ state: useAuthState(), auth: useAuth() }));
  await waitFor(() => expect(result.current.state.loading).toBe(false));
  expect(result.current.auth.session).toBeNull();
  const announce = (event: string, value: typeof session | null) => act(() => {
    for (const [callback] of auth.onAuthStateChange.mock.calls) callback(event, value);
  });
  announce('SIGNED_IN', session);
  expect(result.current.state.user).toEqual(user);
  expect(result.current.auth.session).toEqual(session);
  announce('SIGNED_OUT', null);
  expect(result.current.state.user).toBeNull();
  expect(result.current.auth.user).toBeNull();
  unmount();
  expect(unsubscribe).toHaveBeenCalledTimes(2);
});

it('passes through sign-in results and unsubscribes a service listener', async () => {
  const { result } = renderHook(() => useAuth());
  await waitFor(() => expect(result.current.loading).toBe(false));
  auth.signUp.mockResolvedValue(success);
  auth.signInWithPassword.mockResolvedValue(success);
  const pass = crypto.randomUUID();
  expect(await result.current.signUp(user.email, pass)).toEqual(success);
  expect(await result.current.signIn(user.email, pass)).toEqual(success);
  expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: user.email, password: pass });
  await result.current.signOut();
  expect(auth.signOut).toHaveBeenCalledOnce();
  const observer = vi.fn();
  const stop = authService.onAuthStateChange(observer);
  auth.onAuthStateChange.mock.lastCall![0]('SIGNED_IN', session);
  expect(observer).toHaveBeenCalledWith('SIGNED_IN', session);
  stop();
  expect(unsubscribe).toHaveBeenCalledOnce();
});

it('preserves the current account on failed sign-out, then clears it on retry', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  auth.getUser.mockResolvedValue(success);
  const { result } = renderHook(() => useAuthState());
  await waitFor(() => expect(result.current.user).toEqual(user));
  auth.signOut.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ error: null });
  await act(async () => { await expect(result.current.signOut()).rejects.toThrow('offline'); });
  expect(result.current).toMatchObject({ error: 'offline', user });
  await act(() => result.current.signOut());
  expect(result.current).toMatchObject({ error: null, user: null });
});

it('surfaces failed account operations and clears errors after successful retries', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const { result } = renderHook(() => useAuthState());
  await waitFor(() => expect(result.current.loading).toBe(false));
  const pass = crypto.randomUUID();
  const actions = [
    [request, () => result.current.resetPassword(user.email)],
    [auth.updateUser, () => result.current.updatePassword(pass)],
    [auth.signInWithOAuth, () => result.current.signInWithProvider('github')],
    [auth.signInWithPassword, () => result.current.signIn(user.email, pass)],
    [request, () => result.current.signUp(user.email, pass)],
  ] as const;
  for (const [provider, action] of actions) {
    provider.mockRejectedValueOnce(new Error('try again')).mockResolvedValueOnce(success);
    await act(async () => { await expect(action()).rejects.toThrow('try again'); });
    expect(result.current.error).toBe('try again');
    await act(action);
    expect(result.current.error).toBeNull();
  }
  expect(result.current.user).toEqual(user);
  expect(auth.signInWithOAuth).toHaveBeenCalledWith({
    provider: 'github', options: { redirectTo: window.location.origin + '/auth/callback' },
  });
  expect(request).toHaveBeenCalledWith('recovery', user.email, undefined);
  expect(request).toHaveBeenCalledWith('signup', user.email, undefined, pass);
});

it('fails closed on lookup errors and handles OTP verification failures', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const error = new Error('expired');
  auth.getSession.mockResolvedValueOnce({ ...success, error }).mockResolvedValueOnce(success);
  auth.getUser.mockResolvedValueOnce({ ...success, error }).mockResolvedValueOnce(success);
  expect(await authService.getSession()).toBeNull();
  expect(await authService.isAuthenticated()).toBe(false);
  expect(await authService.getSession()).toEqual(session);
  expect(await authService.isAuthenticated()).toBe(true);
  request.mockRejectedValueOnce(error).mockResolvedValueOnce(success);
  expect(await authService.signInWithMagicLink(user.email)).toEqual({ data: null, error });
  expect(await authService.signInWithMagicLink(user.email)).toEqual(success);
  auth.verifyOtp.mockRejectedValueOnce(error).mockResolvedValueOnce(success);
  expect(await authService.verifyOtp(user.email, 'expired')).toEqual({ data: null, error });
  expect(await authService.verifyOtp(user.email, 'fresh')).toEqual(success);
  expect(auth.verifyOtp).toHaveBeenLastCalledWith({ email: user.email, token: 'fresh', type: 'email' });
});

it('requires sign-in before offering a token on the MCP setup page', async () => {
  render(<MemoryRouter><McpDocs /></MemoryRouter>);
  expect(await screen.findByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  expect(screen.queryByRole('button', { name: 'Copy access token' })).toBeNull();
});

it('keeps the session out of displayed configuration and copies only on demand', async () => {
  auth.getSession.mockResolvedValue(success);
  const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  render(<MemoryRouter><McpDocs /></MemoryRouter>);
  const copy = await screen.findByRole('button', { name: 'Copy access token' });
  expect(document.body).not.toHaveTextContent(session.access_token);
  expect(write).not.toHaveBeenCalled();
  vi.useFakeTimers();
  await act(async () => { fireEvent.click(copy); });
  expect(write).toHaveBeenCalledWith(session.access_token);
  expect(copy).toHaveTextContent('Copied');
  act(() => vi.advanceTimersByTime(2000));
  expect(copy).toHaveTextContent('Copy access token');
  await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: 'Copy' })[0]); });
  expect(write.mock.lastCall![0]).not.toContain(session.access_token);
  act(() => vi.advanceTimersByTime(2000));
});
