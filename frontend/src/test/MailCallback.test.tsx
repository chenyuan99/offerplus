import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import Callback from '../pages/auth/Callback';

const complete = vi.hoisted(() => vi.fn());
vi.mock('../services/mailAuth', () => ({ completeMail: complete }));

function openReset() {
  const recovery = { current: vi.fn(() => true), expires: Date.now() + 60000, update: vi.fn(), close: vi.fn() };
  complete.mockResolvedValueOnce(recovery);
  render(<MemoryRouter initialEntries={['/auth/update-password']}>
    <Routes>
      <Route path="/auth/update-password" element={<Callback />} />
      <Route path="/login" element={<p>Signed out</p>} />
    </Routes>
  </MemoryRouter>);
  return recovery;
}

afterEach(() => vi.resetAllMocks());

it('requires matching passwords and recovers from an unsuccessful reset without closing the link', async () => {
  const recovery = openReset();
  recovery.update.mockResolvedValueOnce('retry').mockResolvedValueOnce('done');
  const password = crypto.randomUUID();
  fireEvent.change(await screen.findByLabelText('New password'), { target: { value: password } });
  const confirm = screen.getByLabelText('Confirm new password');
  fireEvent.change(confirm, { target: { value: 'mismatch' } });
  const submit = screen.getByRole('button', { name: 'Update password' });
  fireEvent.click(submit);
  expect(await screen.findByText(/Enter the same/)).toBeVisible();
  expect(recovery.update).not.toHaveBeenCalled();
  fireEvent.change(confirm, { target: { value: password } });
  fireEvent.click(submit);
  await screen.findByText(/Could not update/);
  expect(recovery.close).not.toHaveBeenCalled();
  fireEvent.click(submit);
  expect(await screen.findByText(/Password updated/)).toBeVisible();
  expect(recovery.update).toHaveBeenCalledTimes(2);
  expect(recovery.close).toHaveBeenCalled();
});

it('closes stale recovery state when another tab changes the active account', async () => {
  const recovery = openReset();
  await screen.findByLabelText('New password');
  recovery.current.mockReturnValue(false);
  act(() => { window.dispatchEvent(new Event('storage')); });
  expect(screen.getByRole('alert')).toHaveTextContent('no longer valid');
  expect(screen.queryByLabelText('New password')).toBeNull();
  expect(recovery.close).toHaveBeenCalledOnce();
  expect(recovery.update).not.toHaveBeenCalled();
});

it('cancels without updating credentials', async () => {
  const recovery = openReset();
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
  expect(await screen.findByText('Signed out')).toBeVisible();
  expect(recovery.update).not.toHaveBeenCalled();
  expect(recovery.close).toHaveBeenCalled();
});
