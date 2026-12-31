import { useH1BNativeFilters, useH1BUniqueValues as useNativeOptions } from '../hooks/useH1BNativeFilters';
import { H1BNativeFilterService as native } from '../services/h1bNativeFilterService';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useH1BData } from '../hooks/useH1BData';
import {
  useH1BFilteredApplications, useH1BStateStatistics, useH1BStatistics,
  useH1BTrends, useH1BUniqueValues, useQuickH1BStats, useTopH1BEmployers,
} from '../hooks/useH1BStatistics';
import { H1BStatisticsService as service } from '../services/h1bStatisticsService';

vi.mock('../services/h1bStatisticsService');
vi.mock('../services/h1bNativeFilterService');

const summary = {
  totalApplications: 3, averageSalary: 80000, medianSalary: 80000, minSalary: 70000,
  maxSalary: 90000, certificationRate: 100, topEmployers: [], statusBreakdown: {},
};
const page = {
  data: [], totalRecords: 60, totalPages: 2, currentPage: 1, pageSize: 50,
  hasNextPage: true, hasPreviousPage: false,
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

it('resets paging on filter and size changes and caches lookup results by field and limit', async () => {
  const load = vi.mocked(service.getFilteredApplications).mockResolvedValue(page);
  vi.mocked(service.getStatistics).mockResolvedValue(summary);
  vi.mocked(service.getUniqueEmployers).mockResolvedValue(['Atlas']);
  vi.mocked(service.getUniqueJobTitles).mockResolvedValue(['Engineer']);
  vi.mocked(service.getUniqueStatuses).mockResolvedValue(['DENIED']);
  const lookup = vi.mocked(service.getUniqueValues).mockResolvedValue(['West']);
  const { result } = renderHook(() => useH1BData({ initialFilters: { status: 'DENIED' } }));
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.statistics).toEqual(summary);
  expect(result.current.getUniqueValues('employer_name', 50)).toEqual(['Atlas']);
  expect(result.current.getUniqueValues('employer_state')).toEqual([]);
  await act(async () => { await result.current.getUniqueValuesAsync('employer_state'); });
  expect(await result.current.getUniqueValuesAsync('employer_state')).toEqual(['West']);
  expect(lookup).toHaveBeenCalledOnce();
  await act(async () => { result.current.getPaginatedData(2); });
  expect(load).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'DENIED' }), 50, 2);
  await act(async () => result.current.applyFilters({ employer: 'Atlas' }));
  expect(load).toHaveBeenLastCalledWith(expect.objectContaining({ employer: 'Atlas', status: 'DENIED' }), 50, 1);
  await act(async () => { result.current.getPaginatedData(2, 25); });
  expect(load).toHaveBeenLastCalledWith(expect.anything(), 25, 1);
  act(() => result.current.applySorting('job_title', 'desc'));
  expect(result.current.sortConfig).toEqual({ column: 'job_title', direction: 'desc' });
  await act(async () => result.current.clearFilters());
  expect(result.current.filters).toMatchObject({ employer: '', status: '' });
});

it('refreshes on schedule, clears cached values and stops polling on unmount', async () => {
  vi.useFakeTimers();
  const cached = vi.mocked(service.getCachedStatistics).mockResolvedValue(summary);
  const { result, unmount } = renderHook(() => useH1BStatistics({ autoRefresh: true, refreshInterval: 500 }));
  await act(async () => { await vi.advanceTimersByTimeAsync(500); });
  expect(result.current.statistics).toEqual(summary);
  expect(cached).toHaveBeenCalledTimes(2);
  result.current.clearCache();
  expect(service.clearCache).toHaveBeenCalledOnce();
  unmount();
  await vi.advanceTimersByTimeAsync(500);
  expect(cached).toHaveBeenCalledTimes(2);
});

it('recovers from a failed uncached load and forwards lookup limits', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(service.getStatistics).mockRejectedValueOnce(new Error('offline')).mockResolvedValue(summary);
  const { result } = renderHook(() => useH1BStatistics({ enableCache: false }));
  await waitFor(() => expect(result.current.error).toBe('offline'));
  await act(() => result.current.refresh());
  expect(result.current).toMatchObject({ loading: false, error: null, statistics: summary });
  await result.current.getUniqueEmployers(2);
  await result.current.getUniqueJobTitles(3);
  await result.current.getUniqueStatuses();
  await result.current.getUniqueValues('state', 5);
  expect(service.getUniqueEmployers).toHaveBeenCalledWith(2);
  expect(service.getUniqueJobTitles).toHaveBeenCalledWith(3);
  expect(service.getUniqueStatuses).toHaveBeenCalledOnce();
  expect(service.getUniqueValues).toHaveBeenCalledWith('state', 5);
});

it('retries page and lookup failures independently without losing filters', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const filters = { employer: 'Atlas' };
  vi.mocked(service.getFilteredApplications).mockRejectedValueOnce(new Error('page failed')).mockResolvedValue(page);
  vi.mocked(service.getUniqueValues).mockRejectedValueOnce(new Error('lookup failed')).mockResolvedValue(['A']);
  const { result } = renderHook(() => ({
    records: useH1BFilteredApplications(filters, 50, 1), options: useH1BUniqueValues('state', 3),
  }));
  await waitFor(() => expect(result.current.records.error).toBe('page failed'));
  expect(result.current.options.error).toBe('lookup failed');
  await act(() => result.current.records.refresh());
  expect(result.current.records.data).toEqual(page);
  expect(result.current.options.error).toBe('lookup failed');
  await act(() => result.current.options.refresh());
  expect(result.current.options).toMatchObject({ values: ['A'], loading: false, error: null });
  expect(service.getFilteredApplications).toHaveBeenLastCalledWith(filters, 50, 1);
});

it('displays the quick summary and state metrics even when rankings and trends need a retry', async () => {
  const employer = { name: 'Atlas', count: 3, averageSalary: 80000, certificationRate: 100 };
  const state = { ...summary, state: 'VA', topEmployer: 'Atlas' };
  const trend = { ...summary, period: '2025', certifiedApplications: 3 };
  vi.mocked(service.getQuickStats).mockResolvedValue(state);
  vi.mocked(service.getStatisticsByState).mockResolvedValue([state]);
  vi.mocked(service.getTopEmployers).mockRejectedValueOnce(new Error('ranking failed'))
    .mockResolvedValue({ data: [employer], totalCount: 7 });
  vi.mocked(service.getTrends).mockRejectedValueOnce(new Error('trends failed')).mockResolvedValue([trend]);
  const { result } = renderHook(() => ({
    quick: useQuickH1BStats(), states: useH1BStateStatistics(),
    ranking: useTopH1BEmployers(1), series: useH1BTrends(undefined, undefined, 'year'),
  }));
  await waitFor(() => expect(result.current.ranking.error).toBe('ranking failed'));
  expect(result.current.series.error).toBe('trends failed');
  expect(result.current.quick.stats.topEmployer).toBe('Atlas');
  expect(result.current.states.stateStats).toEqual([state]);
  await act(() => result.current.ranking.refresh());
  await act(() => result.current.series.refresh());
  expect(result.current.ranking).toMatchObject({ employers: [employer], totalCount: 7, error: null });
  expect(result.current.series).toMatchObject({ trends: [trend], error: null });
});

it('keeps the selected employer through page, sort, size and export retries until cleared', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(native.validateFilters).mockReturnValue({ valid: true, errors: [] });
  const fetch = vi.mocked(native.getFilteredApplications).mockResolvedValue(page);
  const { result } = renderHook(() => useH1BNativeFilters({
    autoFetch: false, initialFilters: { employer: 'Atlas' },
  }));
  expect(fetch).not.toHaveBeenCalled();
  await act(async () => result.current.setPage(2));
  expect(fetch).toHaveBeenLastCalledWith(expect.objectContaining({ employer: 'Atlas' }),
    { pageNumber: 2, pageSize: 20, sortBy: 'id', sortOrder: 'desc' });
  await act(async () => result.current.setSort('job_title', 'asc'));
  expect(result.current.currentPage).toBe(1);
  await act(async () => result.current.setPageSize(50));
  expect(fetch).toHaveBeenLastCalledWith(expect.objectContaining({ employer: 'Atlas' }),
    { pageNumber: 1, pageSize: 50, sortBy: 'job_title', sortOrder: 'asc' });
  const exportAll = vi.mocked(native.exportAllFilteredData).mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce([]);
  await expect(result.current.exportAllData()).rejects.toThrow('offline');
  await expect(result.current.exportAllData()).resolves.toEqual([]);
  expect(exportAll).toHaveBeenLastCalledWith(expect.objectContaining({ employer: 'Atlas' }));
  await act(async () => result.current.clearFilters());
  expect(fetch).toHaveBeenLastCalledWith(expect.objectContaining({ employer: '' }),
    expect.objectContaining({ pageNumber: 1, pageSize: 50 }));
});

it('rejects invalid native filters before fetching and recovers missing options on refresh', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(native.validateFilters).mockReturnValueOnce({ valid: false, errors: ['bad range'] })
    .mockReturnValue({ valid: true, errors: [] });
  vi.mocked(native.getFilteredApplications).mockResolvedValue(page);
  vi.mocked(native.getUniqueEmployers).mockRejectedValueOnce(new Error('offline')).mockResolvedValue(['Atlas']);
  vi.mocked(native.getUniqueJobTitles).mockResolvedValue(['Engineer']);
  vi.mocked(native.getUniqueStatuses).mockResolvedValue(['CERTIFIED']);
  vi.mocked(native.getUniqueValues).mockRejectedValueOnce(new Error('offline')).mockResolvedValue(['WA']);
  const { result } = renderHook(() => useH1BNativeFilters({ autoFetch: false }));
  await act(() => result.current.refresh());
  expect(result.current.error).toMatch(/bad range/);
  expect(native.getFilteredApplications).not.toHaveBeenCalled();
  expect(result.current.uniqueValues.employers).toEqual([]);
  await act(() => result.current.refresh());
  expect(result.current).toMatchObject({ error: null, totalRecords: 60, loading: false });
  expect(result.current.uniqueValues.employers).toEqual(['Atlas']);
  expect(await result.current.getUniqueValues('state', 5)).toEqual([]);
  expect(await result.current.getUniqueValues('state', 5)).toEqual(['WA']);
  expect(native.getUniqueValues).toHaveBeenLastCalledWith('state', 5);
});

it('never exposes partial filter options after a failed lookup and reloads them on remount', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(native.getUniqueEmployers).mockResolvedValue(['Atlas']);
  vi.mocked(native.getUniqueJobTitles).mockRejectedValueOnce(new Error('offline')).mockResolvedValue(['Engineer']);
  vi.mocked(native.getUniqueStatuses).mockResolvedValue(['CERTIFIED']);
  const first = renderHook(useNativeOptions);
  await waitFor(() => expect(first.result.current.error).toBe('offline'));
  expect(first.result.current.uniqueValues.employers).toEqual([]);
  first.unmount();
  const retry = renderHook(useNativeOptions);
  await waitFor(() => expect(retry.result.current.loading).toBe(false));
  expect(retry.result.current.uniqueValues).toEqual({
    employers: ['Atlas'], jobTitles: ['Engineer'], statuses: ['CERTIFIED'],
  });
});
