import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  insert: vi.fn(),
  range: vi.fn(),
  eq: vi.fn(),
  order: vi.fn(),
  select: vi.fn(),
}));
vi.mock('../../lib/supabase', () => ({
  supabase: { auth: { getUser: mocks.getUser }, from: mocks.from },
}));
import { importSimplifyApplications } from '../simplifyImport';
const record = {
  job_title: 'Engineer',
  company_name: 'Acme',
  company_link: '',
  job_link: 'https://example.com/job',
  status: 'applied' as const,
  date_applied: '2026-11-24T00:00:00.000Z',
};
beforeEach(() => {
  vi.resetAllMocks();
  mocks.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
  mocks.from.mockReturnValue(mocks);
  mocks.select.mockReturnValue(mocks);
  mocks.eq.mockReturnValue(mocks);
  mocks.order.mockReturnValue(mocks);
  mocks.range.mockResolvedValue({ data: [], error: null });
  mocks.insert.mockResolvedValue({ error: null });
});
//= openspec/changes/import-from-simplify/specs/application-import/spec.md#requirement-preserve-ownership-and-existing-applications
//# The system SHALL assign all imported records to the authenticated user, ignore CSV ownership fields, recheck the session before writing, and skip duplicates within the CSV and the current user's existing records without updating them.
describe('authenticated import', () => {
  it('assigns ownership, ignores input ownership, deduplicates and preserves existing records', async () => {
    mocks.range.mockResolvedValue({ data: [record] });
    const other = {
      ...record,
      job_link: 'https://example.com/other',
      user_id: 'attacker',
    };
    expect(await importSimplifyApplications([record, other, other], 'user-1')).toEqual({
      inserted: 1,
      skipped: 2,
    });
    expect(mocks.eq).toHaveBeenCalledWith('user_id', 'user-1');
    expect(mocks.insert.mock.calls[0][0]).toEqual([{ ...other, user_id: 'user-1', notes: undefined }]);
  });
  it('pages existing records beyond the default limit', async () => {
    mocks.range.mockResolvedValueOnce({ data: Array(1000).fill(record) }).mockResolvedValueOnce({
      data: [{ ...record, job_link: 'https://example.com/later' }],
    });
    expect(
      await importSimplifyApplications([{ ...record, job_link: 'https://example.com/later' }], 'user-1'),
    ).toEqual({ inserted: 0, skipped: 1 });
    expect(mocks.range).toHaveBeenLastCalledWith(1000, 1999);
    expect(mocks.insert).not.toHaveBeenCalled();
  });
  it('does not write without authentication or after account switch', async () => {
    mocks.getUser.mockResolvedValueOnce({ data: { user: null } });
    await expect(importSimplifyApplications([record], 'user-1')).rejects.toThrow('Sign in');
    mocks.getUser
      .mockResolvedValueOnce({ data: { user: { id: 'user-1' } } })
      .mockResolvedValueOnce({ data: { user: { id: 'user-2' } } });
    await expect(importSimplifyApplications([record], 'user-1')).rejects.toThrow('account changed');
    expect(mocks.insert).not.toHaveBeenCalled();
  });
  it('surfaces read and insert errors', async () => {
    mocks.range.mockResolvedValueOnce({ error: new Error('offline') });
    await expect(importSimplifyApplications([record], 'user-1')).rejects.toThrow('check existing');
    mocks.insert.mockResolvedValueOnce({ error: new Error('denied') });
    await expect(importSimplifyApplications([record], 'user-1')).rejects.toThrow('Import failed');
  });
});

it('rejects the preview if the account switched before confirmation', async () => {
  await expect(importSimplifyApplications([record], 'previous-user')).rejects.toThrow('account changed');
  expect(mocks.from).not.toHaveBeenCalled();
});

it('rechecks existing applications after a lost insert response', async () => {
  mocks.insert.mockResolvedValueOnce({ error: new Error('timeout') });
  await expect(importSimplifyApplications([record], 'user-1')).rejects.toThrow('Import failed');
  mocks.range.mockResolvedValueOnce({ data: [record] });
  await expect(importSimplifyApplications([record], 'user-1')).resolves.toEqual({ inserted: 0, skipped: 1 });
  expect(mocks.insert).toHaveBeenCalledOnce();
});
