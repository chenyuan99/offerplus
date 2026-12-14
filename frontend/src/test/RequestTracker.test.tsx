import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { RequestTracker } from '../referrals/RequestTracker';
import type { ReferralRequest } from '../referrals/types';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const request: ReferralRequest = {
  id: 'request-a', contact_id: 'contact-a', stage: 'requested', application_id: null, follow_up_on: '2026-02-27',
  created_at: '2026-02-20', updated_at: '2026-02-20',
};

function tracker(requests: ReferralRequest[] = [request]) {
  const onUpdate = vi.fn(async () => {});
  const onDelete = vi.fn(async () => {});
  render(<RequestTracker contacts={[
    { id: 'contact-a', employer: 'Example Co', channel: 'email', contact_value: 'test@example.invalid', notes: 'private' },
  ]} requests={requests} applications={[
    { id: 7, company_name: ' example co ', job_title: 'Engineer' },
    { id: 8, company_name: 'Other', job_title: 'Designer' },
  ]} onUpdate={onUpdate} onDelete={onDelete} />);
  return { onUpdate, onDelete };
}

//= openspec/changes/add-referral-manager/specs/referral-manager/spec.md#requirement-request-tracking
//# Users SHALL be able to change stages, link applications, see follow-ups and conversion counts, and copy a draft without sending it.
it('offers matching jobs and saves changed fields together after explicit confirmation', async () => {
  const { onUpdate } = tracker();
  expect(screen.queryByText(/Designer/)).toBeNull();
  fireEvent.change(screen.getByLabelText('Application'), { target: { value: '7' } });
  fireEvent.change(screen.getByLabelText('Stage'), { target: { value: 'referred' } });
  fireEvent.change(screen.getByLabelText('Follow up'), { target: { value: '' } });
  expect(onUpdate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Save changes'));
  await waitFor(() => expect(onUpdate).toHaveBeenCalledWith('request-a', {
    stage: 'referred', application_id: 7, follow_up_on: null,
  }));
});

it('orders reminders by local day and excludes drafts from the conversion rate', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 1, 28, 23, 30));
  tracker([
    { ...request, id: 'request-b', stage: 'draft', follow_up_on: null },
    { ...request, id: 'request-c', stage: 'interview', follow_up_on: '2026-02-28' },
    request,
  ]);
  const items = screen.getAllByRole('listitem');
  expect(within(items[0]).getByText('Overdue')).toBeDefined();
  expect(within(items[1]).getByText('Due today')).toBeDefined();
  expect(screen.getByText(/1 of 2 requests reached referral or later \(50%\). Interviews: 1/)).toBeDefined();
});

it('copies only draft text on demand and never sends anything', async () => {
  const clipboard = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
  const network = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected request'));
  const { onUpdate } = tracker([{ ...request, application_id: 7 }]);
  fireEvent.click(screen.getByText('Review draft'));
  expect(clipboard).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Copy draft'));
  await screen.findByText('Copied. Nothing was sent.');
  const text = clipboard.mock.calls[0][0];
  expect(text).toContain('Engineer role at Example Co');
  expect(text).not.toContain('test@example.invalid');
  expect(text).not.toContain('private');
  expect(network).not.toHaveBeenCalled();
  expect(onUpdate).not.toHaveBeenCalled();
});

it('requires deletion confirmation and redacts failure details', async () => {
  const { onDelete } = tracker();
  onDelete.mockRejectedValueOnce(new Error('sensitive details'));
  fireEvent.click(screen.getByText('Delete request'));
  fireEvent.click(screen.getByText('Cancel'));
  expect(onDelete).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Delete request'));
  fireEvent.click(screen.getByText('Confirm deletion'));
  expect(onDelete).toHaveBeenCalledWith('request-a');
  expect((await screen.findByRole('alert')).textContent).not.toContain('sensitive');
});
