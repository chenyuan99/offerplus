// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const fixture = vi.hoisted(() => ({
  rpc: vi.fn(), from: vi.fn(), read: vi.fn(), create: vi.fn(),
}));
vi.mock('@supabase/supabase-js', () => ({ createClient: fixture.create }));
vi.mock('dotenv', () => ({ config: vi.fn() }));
vi.mock('../../../scripts/applicationCsv', () => ({ readApplicationCsv: fixture.read }));
beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.spyOn(process, 'exit').mockImplementation(() => { throw new Error('Unexpected process exit'); });
  for (const prefix of ['', 'NEXT_PUBLIC_']) vi.stubEnv(prefix + 'SUPABASE_URL', 'https://example.invalid');
  vi.stubEnv('SUPABASE_KEY', 'offline');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'offline');
  fixture.create.mockReturnValue(fixture);
  fixture.rpc.mockResolvedValue({});
  fixture.read.mockReturnValue(['title,job,company,status,date', ...Array.from({ length: 41 }, (_, i) =>
    '"Engineer, ' + i + '",https://example.test/job,https://example.test, OFFER ,2025-01-01')].join('\n'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it.each(['applications', 'tracks_applicationrecord'])(
  'continues %s imports after failed batches and reports only successful rows', async table => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const results = vi.fn().mockResolvedValueOnce({ error: new Error('conflict') })
      .mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce({});
    const insert = vi.fn(() => table === 'applications' ? { select: results } : results());
    fixture.from.mockReturnValue({ insert });
    const loading = table === 'applications'
      ? import('../../scripts/uploadApplications.ts')
      : import('../../../scripts/uploadApplications.ts');
    await vi.waitFor(() => expect(insert).toHaveBeenCalledTimes(2));
    await vi.advanceTimersByTimeAsync(1000);
    await loading;
    expect(fixture.from.mock.calls).toEqual([[table], [table], [table]]);
    expect(insert.mock.calls.map(([batch]) => batch.length)).toEqual([20, 20, 1]);
    expect(insert.mock.calls[2][0][0]).toMatchObject({
      job_title: 'Engineer, 40', status: 'offer', date_applied: '2025-01-01T00:00:00.000Z',
    });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('2 batch errors out of 3'));
    expect(log).toHaveBeenCalledWith(expect.stringContaining('Successfully uploaded 1 records'));
  },
);
