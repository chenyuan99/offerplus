import { H1BViewer } from '../components/h1b/H1BViewer';
import { H1BStatisticsService as statistics } from '../services/h1bStatisticsService';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { EmployerExplorer } from '../components/h1b/EmployerExplorer';
import { H1BExportButton } from '../components/h1b/H1BExportButton';
import { H1BTable } from '../components/h1b/H1BTable';
import { H1BFiltersOptimized } from '../components/h1b/H1BFiltersOptimized';
import { H1BLoadingOverlay, H1BSmartLoadingIndicator } from '../components/h1b/H1BLoadingOverlay';

const from = vi.hoisted(() => vi.fn());
vi.mock('../lib/supabase', () => ({ supabase: { from } }));
vi.mock('../career/usage', () => ({ recordUsage: vi.fn() }));

const filing = {
  employer_name: 'Atlas, Inc.', case_number: 'CASE-1', case_status: 'CERTIFIED',
  job_title: 'Engineer', wage_rate_of_pay_from: 90000, decision_date: '2025-01-01',
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('retries failed employer searches, pages results and treats wildcards literally', async () => {
  vi.useFakeTimers();
  const employer = {
    employer_name: 'Atlas, Inc.', alias: 'Atlas', common_roles: 'Analyst', filings: 20,
    certified: 15, denied: 5, median_annual_wage: 90000, last_decision: '2025-01-01',
  };
  const query = {
    select: vi.fn().mockReturnThis(), ilike: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
    range: vi.fn().mockReturnThis(), abortSignal: vi.fn()
      .mockResolvedValueOnce({ error: new Error('offline') })
      .mockResolvedValueOnce({ data: [employer], count: 21 })
      .mockResolvedValueOnce({ data: [{ ...employer, alias: null, median_annual_wage: null }], count: 21 })
      .mockResolvedValue({ data: null }),
  };
  from.mockReturnValue(query);
  render(<MemoryRouter><EmployerExplorer /></MemoryRouter>);
  const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  await advance(0);
  expect(screen.getByRole('alert')).toHaveTextContent('Could not load employers');
  fireEvent.click(screen.getByText('Retry'));
  await advance(0);
  fireEvent.click(screen.getByRole('button', { name: 'Atlas' }));
  const dialog = screen.getByRole('dialog');
  expect(dialog).toHaveTextContent('Analyst');
  expect(dialog).toHaveTextContent('$90,000');
  fireEvent.click(within(dialog).getByText('Close'));
  fireEvent.click(screen.getByText('Next'));
  await advance(0);
  expect(query.range).toHaveBeenLastCalledWith(20, 39);
  expect(screen.getByText('Next')).toBeDisabled();
  expect(screen.getByText('—')).toBeVisible();
  fireEvent.click(screen.getByText('Previous'));
  const input = screen.getByRole('searchbox');
  fireEvent.change(input, { target: { value: 'A_50%' } });
  await advance(249);
  expect(query.ilike).not.toHaveBeenCalled();
  await advance(1);
  expect(query.ilike).toHaveBeenCalledWith('search_name', '%A\\_50\\%%');
  expect(query.range).toHaveBeenLastCalledWith(0, 19);
  expect(screen.getByText('No matching employers')).toBeVisible();
  fireEvent.change(input, { target: { value: '' } });
  await advance(0);
  expect(query.abortSignal.mock.calls[3][0].aborted).toBe(true);
});

it('opens filing details, toggles sort direction and changes pages and page size', () => {
  const props = {
    onSort: vi.fn(), onPageChange: vi.fn(), onPageSizeChange: vi.fn(),
    data: { totalRecords: 80, totalPages: 4, currentPage: 2, pageSize: 20,
      hasNextPage: true, hasPreviousPage: true,
      data: [filing, ...['DENIED', 'WITHDRAWN', 'OTHER'].map(status => ({
        case_number: status, case_status: status, employer_name: 'Example', job_title: 'Analyst',
      }))] },
  };
  const { rerender } = render(<H1BTable {...props} sortConfig={{ column: 'employer_name', direction: 'asc' }} />);
  fireEvent.click(screen.getByRole('button', { name: 'Employer' }));
  expect(props.onSort).toHaveBeenCalledWith('employer_name', 'desc');
  rerender(<H1BTable {...props} sortConfig={{ column: 'employer_name', direction: 'desc' }} />);
  fireEvent.click(screen.getByRole('button', { name: 'Job Title' }));
  expect(props.onSort).toHaveBeenCalledWith('job_title', 'asc');
  fireEvent.click(screen.getByText('CASE-1'));
  expect(screen.getByRole('dialog')).toHaveTextContent('$90,000');
  fireEvent.click(screen.getByLabelText('Close application details'));
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(screen.getByText('Next'));
  fireEvent.click(screen.getByText('Previous'));
  expect(props.onPageChange.mock.calls).toEqual([[3], [1]]);
  fireEvent.change(screen.getByLabelText('Results per page'), { target: { value: '50' } });
  expect(props.onPageSizeChange).toHaveBeenCalledWith(50);
});

it('exports only the chosen scope and recovers after a failed full export', async () => {
  vi.useFakeTimers();
  const alert = vi.fn();
  vi.stubGlobal('alert', alert);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const save = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:example');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const load = vi.fn().mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce([filing, { ...filing, case_number: 'CASE-2' }]);
  render(<H1BExportButton data={[filing]} totalRecords={2} onExportAll={load} />);
  const choose = async (name: string) => {
    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    await act(async () => { fireEvent.click(screen.getByText(name)); });
  };
  await choose('Current Page');
  expect(load).not.toHaveBeenCalled();
  const csv = await (save.mock.calls[0][0] as Blob).text();
  expect(csv).toContain('"Atlas, Inc."');
  expect(csv).not.toContain('CASE-2');
  await choose('All Filtered Results');
  expect(alert).toHaveBeenCalledWith('Export failed. Please try again.');
  expect(click).toHaveBeenCalledOnce();
  await choose('All Filtered Results');
  expect(await (save.mock.calls[1][0] as Blob).text()).toContain('CASE-2');
  expect(screen.getByText(/Exported 2 records/)).toBeVisible();
  act(() => vi.advanceTimersByTime(3000));
  expect(screen.queryByText(/Exported/)).toBeNull();
});

it('commits only the latest search and converts salary bounds and select options', () => {
  vi.useFakeTimers();
  const change = vi.fn();
  const clear = vi.fn();
  render(<H1BFiltersOptimized
    filters={{ employer: '', status: '', jobTitle: '', searchTerm: 'initial', minSalary: null, maxSalary: null }}
    uniqueValues={{ employers: ['Atlas'], statuses: ['CERTIFIED'], jobTitles: ['Analyst'] }}
    onFiltersChange={change} onClearFilters={clear} />);
  const search = screen.getByPlaceholderText(/Search by employer/);
  for (const value of ['West', 'East']) fireEvent.change(search, { target: { value } });
  act(() => vi.advanceTimersByTime(300));
  expect(change.mock.calls).toEqual([[{ searchTerm: 'East' }]]);
  for (const [label, value, key] of [
    ['Employer', 'Atlas', 'employer'], ['Case Status', 'CERTIFIED', 'status'], ['Job Title', 'Analyst', 'jobTitle'],
    ['Min Salary', '90000', 'minSalary'], ['Max Salary', '120000', 'maxSalary'],
  ]) {
    fireEvent.change(screen.getByLabelText(new RegExp(label)), { target: { value } });
    expect(change).toHaveBeenLastCalledWith({ [key]: Number(value) || value });
  }
  fireEvent.click(screen.getByText('Clear Filters'));
  expect(clear).toHaveBeenCalledOnce();
});

it('changes the loading explanation at cache thresholds and clears it on completion', () => {
  const { rerender } = render(<H1BLoadingOverlay isLoading showCacheInfo />);
  expect(screen.getByText(/Loading fresh data/)).toBeVisible();
  rerender(<H1BLoadingOverlay isLoading showCacheInfo cacheHitRate={40} />);
  expect(screen.getByText(/cache and database/)).toBeVisible();
  rerender(<H1BLoadingOverlay isLoading showCacheInfo cacheHitRate={70} />);
  expect(screen.getByText(/Lightning fast/)).toBeVisible();
  rerender(<H1BLoadingOverlay isLoading showCacheInfo cacheHitRate={75} overlay={false} />);
  expect(screen.getByText(/Cache hit rate: 75%/)).toBeVisible();
  rerender(<H1BLoadingOverlay isLoading={false} />);
  expect(screen.queryByText(/Cache hit rate/)).toBeNull();
});

it('prioritizes cache feedback over the slow-query warning and clears it on completion', () => {
  const status = (cacheHitRate: number, queryTime: number) =>
    <H1BSmartLoadingIndicator isLoading cacheHitRate={cacheHitRate} queryTime={queryTime} />;
  const { rerender } = render(status(0, 1000));
  expect(screen.getByText('Fetching data...')).toBeVisible();
  expect(screen.queryByText(/Cache:/)).toBeNull();
  rerender(status(0, 1001));
  expect(screen.getByText('Processing large dataset...')).toBeVisible();
  rerender(status(50, 1100));
  expect(screen.getByText('Checking cache and database...')).toBeVisible();
  rerender(status(80.6, 1200));
  expect(screen.getByText('Retrieving from cache...')).toBeVisible();
  expect(screen.getByText(/Cache: 81% • 1200ms/)).toBeVisible();
  rerender(<H1BSmartLoadingIndicator isLoading={false} />);
  expect(screen.queryByText(/Retrieving|Cache:/)).toBeNull();
});

it('retries the original H-1B search and only shares the filtered URL on request', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(statistics, 'getUniqueEmployers').mockResolvedValue(['Atlas']);
  vi.spyOn(statistics, 'getUniqueStatuses').mockResolvedValue(['CERTIFIED']);
  vi.spyOn(statistics, 'getUniqueJobTitles').mockResolvedValue(['Engineer']);
  const load = vi.spyOn(statistics, 'getFilteredApplications').mockRejectedValueOnce(new Error('search offline'))
    .mockResolvedValue({ data: [], totalRecords: 0, totalPages: 0, currentPage: 1,
      pageSize: 50, hasPreviousPage: false, hasNextPage: false });
  vi.spyOn(statistics, 'getStatistics').mockResolvedValue({
    totalApplications: 0, averageSalary: 0, medianSalary: 0, minSalary: 0, maxSalary: 0,
    certificationRate: 0, statusBreakdown: {}, topEmployers: [],
  });
  const copy = vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('denied')).mockResolvedValue();
  render(<MemoryRouter initialEntries={['/h1b?employer=Atlas&session=private']}><H1BViewer /></MemoryRouter>);
  expect(await screen.findByText('search offline')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('No applications found')).toBeVisible();
  expect(load).toHaveBeenLastCalledWith(expect.objectContaining({ employer: 'Atlas' }), 50, 1);
  expect(copy).not.toHaveBeenCalled();
  const share = screen.getByRole('button', { name: 'Copy Link' });
  await act(async () => { fireEvent.click(share); });
  await act(async () => { fireEvent.click(share); });
  expect(copy).toHaveBeenCalledTimes(2);
  for (const [url] of copy.mock.calls) expect(new URL(url).search).toBe('?employer=Atlas');
});
