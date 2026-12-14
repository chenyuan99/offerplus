import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { ReferralImport } from '../referrals/ReferralImport';

const { from, upsert } = vi.hoisted(() => ({ from: vi.fn(), upsert: vi.fn() }));
vi.mock('../lib/supabase', () => ({ supabase: { from } }));

const source = '## Example Robotics\nEmail: example@example.invalid\n![avatar](https://example.invalid/image)\nNotes: synthetic-note\n## Example Labs\n微信：test-handle';
const props = { userId: 'synthetic-owner', onImported: vi.fn(), onClose: vi.fn() };

beforeEach(() => {
  vi.clearAllMocks();
  from.mockReturnValue({ upsert });
  upsert.mockResolvedValue({ error: null });
});

function choose(file = new File([source], 'example.md')) {
  const input = screen.getByLabelText(/Choose Markdown file|Reading…/);
  fireEvent.change(input, { target: { files: [file] } });
}

//= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-selective-save
//# The importer SHALL persist only selected fields for the current owner and avoid duplicate rows on retry.
it('previews without sending data, saves only checked rows and preserves selection after a failed save', async () => {
  render(<ReferralImport {...props} />);
  choose();
  const contact = await screen.findByRole('checkbox', { name: /Example Labs/ });
  expect(screen.getAllByRole('checkbox')).toHaveLength(2);
  expect(screen.queryByRole('img')).toBeNull();
  expect(screen.queryByText(/synthetic-note/)).toBeNull();
  expect(from).not.toHaveBeenCalled();
  const save = screen.getByRole('button', { name: 'Save selected' });
  expect(save.hasAttribute('disabled')).toBe(true);
  fireEvent.click(contact);
  upsert.mockResolvedValueOnce({ error: new Error('avoid sensitive diagnostics') });
  fireEvent.click(save);
  expect((await screen.findByRole('alert')).textContent).toMatch(/^Could not confirm/);
  expect(screen.queryByText(/sensitive diagnostics/)).toBeNull();
  fireEvent.click(save);
  await waitFor(() => expect(props.onImported).toHaveBeenCalledOnce());
  expect(from).toHaveBeenCalledWith('referral_contacts');
  expect(upsert).toHaveBeenCalledTimes(2);
  for (const args of upsert.mock.calls) {
    expect(args).toEqual([
      [{ user_id: props.userId, employer: 'Example Labs', channel: 'wechat', contact_value: 'test-handle' }],
      { onConflict: 'user_id,employer,channel,contact_value', ignoreDuplicates: true },
    ]);
  }
  expect(screen.queryByRole('checkbox')).toBeNull();
});

//= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-local-preview
//# The importer SHALL preview selected Markdown locally without following embedded links and clear the preview on cancel or identity change.
it('discards the preview on cancel, page exit and account change', async () => {
  const view = render(<ReferralImport {...props} />);
  choose();
  await screen.findByText('Example Labs');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(props.onClose).toHaveBeenCalledOnce();
  expect(screen.queryByText('Example Labs')).toBeNull();
  choose();
  await screen.findByText('Example Labs');
  act(() => { globalThis.dispatchEvent(new Event('pagehide')); });
  expect(screen.queryByText('Example Labs')).toBeNull();
  choose();
  await screen.findByText('Example Labs');
  view.rerender(<ReferralImport {...props} userId="other-account" />);
  expect(screen.queryByText('Example Labs')).toBeNull();
  expect(from).not.toHaveBeenCalled();
});

it('ignores pending file reads after a replacement or cancellation', async () => {
  render(<ReferralImport {...props} />);
  const file = new File([], 'slow.md');
  let finish!: (text: string) => void;
  const pending = new Promise<string>(resolve => { finish = resolve; });
  vi.spyOn(file, 'text').mockReturnValue(pending);
  choose(file);
  choose(new File(['# Empty'], 'empty.md'));
  expect((await screen.findByRole('alert')).textContent).toMatch(/^No contacts found/);
  choose(file);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await act(async () => { finish(source); await pending; });
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(from).not.toHaveBeenCalled();
});
