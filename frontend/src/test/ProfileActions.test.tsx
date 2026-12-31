import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Profile } from '../pages/Profile';

const api = vi.hoisted(() => ({
  getSession: vi.fn(), onAuthStateChange: vi.fn(), getUser: vi.fn(), invoke: vi.fn(),
  from: vi.fn(), select: vi.fn(), order: vi.fn(), insert: vi.fn(), delete: vi.fn(), eq: vi.fn(), upload: vi.fn(),
}));
vi.mock('../lib/supabase', () => ({
  supabase: { auth: api, functions: api, from: api.from }, uploadResume: api.upload,
}));
vi.mock('../components/ProfileResumeSettings', () => ({ ProfileResumeSettings: () => null }));
vi.mock('../components/DocumentManager', () => ({ DocumentManager: () => null }));

const user = { id: 'owner', email: 'owner@example.test', user_metadata: {} };
const unsubscribe = vi.fn();
function profile() {
  return render(<MemoryRouter initialEntries={['/profile']}><Routes>
    <Route path="/profile" element={<Profile />} />
    <Route path="/login" element={<p>Login page</p>} />
  </Routes></MemoryRouter>);
}
beforeEach(() => {
  vi.resetAllMocks();
  api.getSession.mockResolvedValue({ data: { session: { user } } });
  api.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe } } });
  api.getUser.mockResolvedValue({ data: { user } });
  api.from.mockReturnValue(api);
  api.select.mockReturnValue(api);
  api.order.mockResolvedValue({ data: [] });
});
afterEach(() => vi.restoreAllMocks());

it('returns to sign-in when the initial session is missing or another tab signs out', async () => {
  api.getSession.mockResolvedValueOnce({ data: { session: null } });
  const first = profile();
  await screen.findByText('Login page');
  first.unmount();
  profile();
  await screen.findByText('My Profile');
  act(() => { api.onAuthStateChange.mock.lastCall![0]('SIGNED_OUT', null); });
  expect(screen.getByText('Login page')).toBeVisible();
  expect(unsubscribe).toHaveBeenCalledTimes(2);
});

it('keeps imported details when a resume upload fails and allows a file retry', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const { container } = profile();
  await screen.findByText('My Profile');
  const input = container.querySelector('input[accept*="json"]')!;
  const choose = (text: string) => fireEvent.change(input, { target: { files: [new File([text], 'profile.json')] } });
  choose('{');
  await screen.findByText(/Failed to parse profile JSON/);
  expect(api.upload).not.toHaveBeenCalled();
  api.upload.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('Retry later'))
    .mockResolvedValueOnce({ fileName: 'retry.pdf', fileSize: 2048, publicUrl: 'https://example.test/file' });
  choose(JSON.stringify({
    nameData: { firstName: 'Jo', lastName: 'Lee' }, contactData: { phoneNumber: '555' },
    addressData: { line1: '1 Sample', postalCode: '00001' },
    resumeData: { fileName: 'draft.pdf', resumeBase64: btoa('sample') },
  }));
  await screen.findByText(/resume upload failed: offline/);
  expect(screen.getByLabelText('First Name')).toHaveValue('Jo');
  expect(screen.getByLabelText('Last Name')).toHaveValue('Lee');
  expect(screen.getByLabelText('Street Address')).toHaveValue('1 Sample');
  const retry = () => fireEvent.change(screen.getByLabelText(/Upload Resume/), {
    target: { files: [new File(['sample'], 'retry.pdf')] },
  });
  retry();
  await screen.findByText(/Retry later/);
  retry();
  expect(await screen.findByText('retry.pdf')).toBeVisible();
  expect(screen.getByText('2 KB')).toBeVisible();
  expect(screen.queryByText(/Retry later/)).toBeNull();
});

it('cleans up temporary markdown URLs after a successful retry', async () => {
  api.invoke.mockResolvedValueOnce({ error: new Error('unavailable') }).mockResolvedValueOnce({ data: '# Profile' });
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:profile');
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  const save = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  profile();
  const download = await screen.findByText('Download profile.md');
  fireEvent.click(download);
  await screen.findByText('unavailable');
  expect(create).not.toHaveBeenCalled();
  fireEvent.click(download);
  await waitFor(() => expect(revoke).toHaveBeenCalledWith('blob:profile'));
  expect(save).toHaveBeenCalledOnce();
  expect(await (create.mock.calls[0][0] as Blob).text()).toBe('# Profile');
  expect(api.invoke).toHaveBeenCalledWith('profile-markdown');
});

it('displays a new key only after persistence and removes the selected key on revocation', async () => {
  const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  profile();
  await screen.findByText('No API keys yet.');
  fireEvent.click(screen.getByText('New Key'));
  const create = screen.getByText('Create');
  expect(create).toBeDisabled();
  fireEvent.change(screen.getByPlaceholderText(/Key name/), { target: { value: '  Local tool  ' } });
  api.insert.mockResolvedValueOnce({ error: new Error('offline') }).mockResolvedValueOnce({});
  fireEvent.click(create);
  await waitFor(() => expect(create).toBeEnabled());
  expect(screen.queryByText(/Copy this key now/)).toBeNull();
  api.order.mockResolvedValueOnce({ data: [{ name: 'Local tool', id: 'one', created_at: '2026-01-01' }] });
  fireEvent.click(create);
  const code = await screen.findByText(/^op_[a-f0-9]{64}$/);
  const saved = api.insert.mock.lastCall![0];
  expect(saved).toEqual({ name: 'Local tool', user_id: user.id, key_hash: expect.stringMatching(/^[a-f0-9]{64}$/) });
  expect(JSON.stringify(saved)).not.toContain(code.textContent);
  fireEvent.click(within(code.parentElement!).getByRole('button'));
  expect(write).toHaveBeenCalledWith(code.textContent);
  fireEvent.click(screen.getByText("I've saved it"));
  expect(code).not.toBeInTheDocument();
  api.delete.mockReturnValue(api);
  fireEvent.click(within(screen.getByText('Local tool').parentElement!.parentElement!).getByRole('button'));
  await screen.findByText('No API keys yet.');
  expect(api.eq).toHaveBeenCalledWith('id', 'one');
});
