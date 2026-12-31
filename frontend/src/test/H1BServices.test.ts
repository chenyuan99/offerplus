import { afterEach, expect, it, vi } from 'vitest';
import { H1BStatisticsService as stats } from '../services/h1bStatisticsService';
import { H1BNativeFilterService as native } from '../services/h1bNativeFilterService';

const db = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock('../lib/supabase', () => ({ supabase: db }));

function query(data: unknown = null, count?: number, message?: string) {
  const chain = {
    data, count, error: message ? { message } : null,
    select: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
    range: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(), ilike: vi.fn().mockReturnThis(),
    or: vi.fn().mockReturnThis(), not: vi.fn().mockReturnThis(), neq: vi.fn().mockReturnThis(),
  };
  db.from.mockReturnValue(chain);
  return chain;
}

afterEach(() => {
  stats.clearCache();
  vi.useRealTimers();
  vi.resetAllMocks();
});

const filters = {
  employer: 'Atlas', jobTitle: 'Engineer', status: 'CERTIFIED',
  minSalary: 80000, maxSalary: 140000, searchTerm: 'West',
};

it.each([
  ['native', () => native.getFilteredApplications(filters, { pageSize: 10, pageNumber: 2 })],
  ['statistics', () => stats.getFilteredApplications(filters, 10, 2)],
] as const)('applies all constraints before paging in the %s service', async (_, load) => {
  const q = query([{ id: 8 }], 21);
  expect(await load()).toEqual({
    data: [{ id: 8 }], totalRecords: 21, totalPages: 3, currentPage: 2,
    pageSize: 10, hasNextPage: true, hasPreviousPage: true,
  });
  expect(db.from).toHaveBeenCalledWith('h1b_applications');
  expect(q.select).toHaveBeenCalledWith('*', { count: 'exact' });
  expect(q.ilike).toHaveBeenCalledWith('employer_name', '%Atlas%');
  expect(q.ilike).toHaveBeenCalledWith('job_title', '%Engineer%');
  expect(q.eq).toHaveBeenCalledWith('case_status', 'CERTIFIED');
  expect(q.or.mock.calls).toEqual([
    ['wage_rate_of_pay_from.gte.80000,wage_rate_of_pay_to.gte.80000'],
    ['wage_rate_of_pay_from.lte.140000,wage_rate_of_pay_to.lte.140000'],
    ['employer_name.ilike.%West%,job_title.ilike.%West%,case_number.ilike.%West%'],
  ]);
  expect(q.order).toHaveBeenCalledWith('id', { ascending: false });
  expect(q.range).toHaveBeenCalledWith(10, 19);
});

it('clamps invalid page bounds and omits empty filters', async () => {
  const q = query();
  const page = await native.getFilteredApplications(
    { employer: ' ', minSalary: 0, maxSalary: null },
    { pageSize: 101, pageNumber: -1, sortBy: 'job_title', sortOrder: 'asc' },
  );
  expect(q.ilike).not.toHaveBeenCalled();
  expect(q.or).not.toHaveBeenCalled();
  expect(q.order).toHaveBeenCalledWith('job_title', { ascending: true });
  expect(q.range).toHaveBeenCalledWith(0, 99);
  expect(page).toMatchObject({ data: [], totalPages: 0, hasNextPage: false, hasPreviousPage: false });
  expect(await stats.getFilteredApplications()).toMatchObject({ data: [], totalRecords: 0, pageSize: 20 });
});

it('rejects invalid requests before reading records', async () => {
  const invalid = { minSalary: -1, maxSalary: -2, searchTerm: 'x'.repeat(101) };
  for (const service of [native, stats]) {
    expect(service.validateFilters(invalid).errors).toHaveLength(4);
    expect(service.validateFilters({ searchTerm: 'x'.repeat(100) }).valid).toBe(true);
  }
  await expect(stats.getFilteredApplications(invalid)).rejects.toThrow(/Minimum salary/);
  expect(db.from).not.toHaveBeenCalled();
});

it('counts unknown outcomes but excludes missing wages from salary statistics', async () => {
  query([
    { employer_name: 'B', case_status: 'DENIED', wage_rate_of_pay_from: 90000 },
    { employer_name: 'A', case_status: 'CERTIFIED', wage_rate_of_pay_to: 70000 },
    { employer_name: 'A', case_status: 'CERTIFIED-WITHDRAWN', wage_rate_of_pay_from: 80000 },
    {},
  ]);
  expect(await native.getFilteredStatistics()).toEqual({
    totalApplications: 4, averageSalary: 80000, medianSalary: 80000,
    minSalary: 70000, maxSalary: 90000, certificationRate: 50,
    statusBreakdown: { DENIED: 1, CERTIFIED: 1, 'CERTIFIED-WITHDRAWN': 1, Unknown: 1 },
    topEmployers: [{ name: 'A', count: 2 }, { name: 'B', count: 1 }],
  });
});

it('caps filtered exports and sorts newest first', async () => {
  const q = query([{ id: 5 }]);
  expect(await native.exportAllFilteredData({ employer: ' Atlas ' })).toEqual([{ id: 5 }]);
  expect(q.limit).toHaveBeenCalledWith(50000);
  expect(q.ilike).toHaveBeenCalledWith('employer_name', '%Atlas%');
  expect(q.order).toHaveBeenCalledWith('id', { ascending: false });
});

it.each(['timeout', 'canceling statement', 'relation missing', 'table does not exist'])(
  'falls back to empty aggregates and exports for %s', async message => {
    query();
    const empty = await native.getFilteredStatistics();
    expect(empty).toMatchObject({ totalApplications: 0, certificationRate: 0, topEmployers: [] });
    query(null, 0, message);
    expect(await native.getFilteredStatistics()).toEqual(empty);
    expect(await native.exportAllFilteredData()).toEqual([]);
  },
);

it('propagates access errors instead of treating them as empty results', async () => {
  query(null, 0, 'denied');
  for (const load of [
    native.getFilteredStatistics(), native.exportAllFilteredData(), native.getFilteredApplications(),
    stats.getFilteredApplications(), native.getUniqueValues('state'), stats.getUniqueValuesNative('state'),
  ]) await expect(load).rejects.toThrow('denied');
});

it.each([
  ['employer_name', 'employer', () => native.getUniqueEmployers(), 'get_h1b_unique_employers'],
  ['job_title', 'jobTitle', () => native.getUniqueJobTitles(), 'get_h1b_unique_job_titles'],
  ['case_status', 'status', () => native.getUniqueStatuses(), 'get_h1b_unique_statuses'],
] as const)('resolves %s aliases and handles RPC errors', async (field, alias, load, rpc) => {
  db.rpc.mockResolvedValue({ data: ['West'] });
  expect(await stats.getUniqueValues(field, 2)).toEqual(['West']);
  expect(await stats.getUniqueValues(alias)).toEqual(['West']);
  expect(db.rpc.mock.calls.map(call => call[0])).toEqual([rpc, rpc]);
  db.rpc.mockResolvedValueOnce({ data: null });
  expect(await load()).toEqual([]);
  db.rpc.mockResolvedValueOnce({ data: { error: true, message: 'invalid' } });
  await expect(load()).rejects.toThrow('invalid');
  db.rpc.mockResolvedValueOnce({ error: { message: 'offline' } });
  await expect(load()).rejects.toThrow('offline');
});

it('falls back to sorted distinct nonblank strings when the lookup RPC is unavailable', async () => {
  db.rpc.mockRejectedValue(new Error('offline'));
  const q = query(['West', ' ', null, 7, 'East', 'West'].map(employer_name => ({ employer_name })));
  expect(await stats.getUniqueValues('employer_name', 10)).toEqual(['East', 'West']);
  expect(q.limit).toHaveBeenCalledWith(10);
  expect(await native.getUniqueValues('employer_name', 10)).toEqual(['East', 'West']);
  query();
  expect(await stats.getUniqueValues('state')).toEqual([]);
  expect(await native.getUniqueValues('state')).toEqual([]);
});

it('isolates cached employers, refreshes at five minutes and retains stale data on failure', async () => {
  vi.useFakeTimers();
  const atlas = { employer: 'Atlas' };
  db.rpc.mockResolvedValueOnce({ data: { totalApplications: 8, averageSalary: 70000, certificationRate: 50 } })
    .mockResolvedValueOnce({ data: {} }).mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ data: { totalApplications: 9 } });
  const first = await stats.getCachedStatistics(atlas);
  expect(first.topEmployers).toEqual([{ name: 'Atlas', count: 8 }]);
  expect(db.rpc).toHaveBeenCalledWith('get_h1b_stats_by_employer', { p_employer: 'Atlas' });
  expect((await stats.getCachedStatistics({ employer: 'Other' })).totalApplications).toBe(0);
  vi.advanceTimersByTime(299999);
  expect(await stats.getCachedStatistics(atlas)).toEqual(first);
  expect(db.rpc).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(1);
  expect(await stats.getCachedStatistics(atlas)).toEqual(first);
  expect((await stats.getCachedStatistics(atlas)).totalApplications).toBe(9);
});

it('distinguishes unavailable summaries from a populated employer ranking', async () => {
  db.rpc.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ data: {} })
    .mockResolvedValueOnce({ data: { totalApplications: 3, topEmployers: [{ name: 'Atlas' }] } });
  expect((await stats.getQuickStats()).topEmployer).toBe('N/A');
  expect((await stats.getQuickStats()).topEmployer).toBe('N/A');
  stats.clearCache();
  expect(await stats.getQuickStats()).toMatchObject({ totalApplications: 3, topEmployer: 'Atlas' });
});

it('backs off between transient failures and surfaces the final error on exhaustion', async () => {
  vi.useFakeTimers();
  db.rpc.mockResolvedValue({ error: { message: 'offline' } });
  const failure = expect(stats.getStatisticsWithRetry()).rejects.toThrow('offline');
  await vi.advanceTimersByTimeAsync(1999);
  expect(db.rpc).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(4000);
  expect(db.rpc).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  await failure;
  expect(db.rpc).toHaveBeenCalledTimes(3);
  db.rpc.mockResolvedValueOnce({ data: { averageSalary: 80000, certificationRate: 60 } });
  expect((await stats.getStatisticsWithRetry()).averageSalary).toBe(80000);
});

it('sends UTC calendar bounds and normalizes missing employer metrics', async () => {
  db.rpc.mockResolvedValueOnce({ data: [{ period: '2025' }] })
    .mockResolvedValueOnce({ data: [{ name: 'Atlas', count: 2 }] });
  expect(await stats.getTrends(new Date('2024-12-31T22:00:00-05:00'), new Date('2025-12-31'), 'year'))
    .toEqual([{ period: '2025' }]);
  expect(db.rpc).toHaveBeenCalledWith('get_h1b_trends', {
    p_start_date: '2025-01-01', p_end_date: '2025-12-31', p_group_by: 'year',
  });
  expect(await stats.getTopEmployers(1)).toEqual({
    totalCount: 1, data: [{ name: 'Atlas', count: 2, averageSalary: 0, certificationRate: 0 }],
  });
});

it('handles absent analytics separately from failed requests', async () => {
  db.rpc.mockResolvedValue({ data: null });
  expect(await stats.getTrends()).toEqual([]);
  expect(await stats.getStatisticsByState()).toEqual([]);
  expect(await stats.getTopEmployers()).toEqual({ data: [], totalCount: 0 });
  db.rpc.mockResolvedValue({ error: { message: 'denied' } });
  await expect(stats.getTrends()).rejects.toThrow('denied');
  await expect(stats.getStatisticsByState()).rejects.toThrow('denied');
  await expect(stats.getTopEmployers()).rejects.toThrow('denied');
});
