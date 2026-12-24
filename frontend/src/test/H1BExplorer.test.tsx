import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { H1BViewerNative } from '../components/h1b/H1BViewerNative';
import { H1BNativeFilterService as service } from '../services/h1bNativeFilterService';
import { H1BStatisticsService } from '../services/h1bStatisticsService';
import { supabase } from '../lib/supabase';

afterEach(() => vi.restoreAllMocks());

it('requests all distinct statuses before the API applies its row cap', async () => {
  const statuses = ['CERTIFIED', 'CERTIFIED-WITHDRAWN', 'DENIED', 'WITHDRAWN'];
  const rpc = vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: statuses, error: null } as never);
  expect(await service.getUniqueStatuses()).toEqual(statuses);
  expect(rpc).toHaveBeenCalledWith('get_h1b_unique_statuses');
});

function explorer() {
  vi.spyOn(service, 'getUniqueEmployers').mockResolvedValue([]);
  vi.spyOn(service, 'getUniqueStatuses').mockResolvedValue([]);
  vi.spyOn(service, 'getUniqueJobTitles').mockResolvedValue([]);
  render(<MemoryRouter initialEntries={['/h1b?search=Engineer']}><H1BViewerNative /></MemoryRouter>);
}

//= openspec/changes/improve-mobile-h1b/specs/improve-mobile-h1b/spec.md#requirement-honest-results
//# The explorer SHALL distinguish loading, failed requests and empty matches while preserving the query on retry.
it('distinguishes a failed search from a successful empty retry and retains the query', async () => {
  const fetch = vi.spyOn(service, 'getFilteredApplications')
    .mockRejectedValueOnce(new Error('timeout'))
    .mockResolvedValue({ data: [], totalRecords: 0, currentPage: 1, totalPages: 0, pageSize: 50,
      hasNextPage: false, hasPreviousPage: false });
  explorer();
  expect(screen.getByText('Loading filings…')).toBeVisible();
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('No applications found')).toBeVisible();
  expect(fetch.mock.lastCall?.[0]?.searchTerm).toBe('Engineer');
  expect(screen.getByLabelText('Search Applications')).toHaveValue('Engineer');
  fireEvent.click(screen.getByText('Clear filters'));
  expect(screen.getByLabelText('Search Applications')).toHaveValue('');
});

it('propagates database timeouts instead of returning empty rows', async () => {
  const range = vi.fn().mockResolvedValue({ error: { message: 'timeout' } });
  vi.spyOn(supabase, 'from').mockReturnValue({ select: () => ({ order: () => ({ range }) }) } as unknown as ReturnType<typeof supabase.from>);
  await expect(service.getFilteredApplications()).rejects.toThrow('timeout');
});

it('leaves search results usable if the statistics service fails', async () => {
  vi.spyOn(service, 'getFilteredApplications').mockResolvedValue({
    data: [{ case_number: 'A1', employer_name: 'Atlas', job_title: 'Engineer', case_status: 'CERTIFIED',
      decision_date: '2025-06-30T00:00:00Z', wage_rate_of_pay_from: 53.25, wage_unit_of_pay: 'Hour' }],
    totalRecords: 1, currentPage: 1, totalPages: 1, pageSize: 50, hasNextPage: false, hasPreviousPage: false,
  });
  vi.spyOn(H1BStatisticsService, 'getCachedStatistics').mockRejectedValue(new Error('unavailable'));
  explorer();
  fireEvent.click(screen.getByText('Overall statistics'));
  expect(await screen.findByText('Retry statistics')).toBeVisible();
  expect(screen.getByRole('button', { name: 'A1' })).toBeVisible();
  expect(screen.getByText('Jun 30, 2025')).toBeVisible();
  expect(screen.getByText('$53.25').closest('td')).toHaveTextContent('$53.25 / Hour');
});
