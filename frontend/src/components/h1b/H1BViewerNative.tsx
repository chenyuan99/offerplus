import { OwlfferLoader } from '../OwlfferLoader';
import { useCallback, useState } from 'react';
import { useH1BNativeFilters } from '../../hooks/useH1BNativeFilters';
import { useUrlFilters } from '../../hooks/useUrlFilters';
import { H1BFiltersComponent } from './H1BFilters';
import { H1BStatisticsComponent } from './H1BStatistics';
import { H1BTable } from './H1BTable';
import { H1BUrlExamples } from './H1BUrlExamples';
import { H1BExportButton } from './H1BExportButton';
import { H1BFilters } from '../../types/h1b';

//= openspec/changes/animate-search-loading/specs/search-loading/spec.md#requirement-pending-searches
//# Job postings, companies, company details, internships and H-1B filings SHALL label pending requests immediately and delay the searching pose for at least 250 milliseconds.
export function H1BViewerNative() {
  // URL-synchronized filters
  const {
    filters: urlFilters,
    updateFilters: updateUrlFilters,
    clearFilters: clearUrlFilters,
    getShareableUrl
  } = useUrlFilters();

  // Native Supabase filtering
  const {
    data,
    paginatedData,
    uniqueValues,
    loading,
    debouncing,
    error,
    totalRecords,
    sortConfig,
    updateFilters: updateDataFilters,
    clearFilters: clearDataFilters,
    setPage,
    setPageSize,
    setSort,
    refresh,
    exportAllData
  } = useH1BNativeFilters({
    initialFilters: urlFilters,
    initialPageSize: 50,
    autoFetch: true,
    debounceMs: 300
  });

  // Handle filter changes (sync with URL and data)
  const handleFiltersChange = useCallback((newFilters: Partial<H1BFilters>) => {
    updateUrlFilters(newFilters);
    updateDataFilters(newFilters);
  }, [updateUrlFilters, updateDataFilters]);

  // Handle clear filters (sync with URL and data)
  const handleClearFilters = useCallback(() => {
    clearUrlFilters();
    clearDataFilters();
  }, [clearUrlFilters, clearDataFilters]);

  // Handle page changes
  const handlePageChange = useCallback((page: number) => {
    setPage(page);
  }, [setPage]);

  // Handle page size changes
  const handlePageSizeChange = useCallback((newPageSize: number) => {
    setPageSize(newPageSize);
  }, [setPageSize]);

  // Handle sorting
  const handleSort = useCallback((column: string, direction: 'asc' | 'desc') => {
    console.log('Sorting:', column, direction);
    setSort(column, direction);
  }, [setSort]);

  // Get unique values for dropdowns (sync version for backward compatibility)
  const getUniqueValuesSync = useCallback((field: string, limit?: number): string[] => {
    switch (field) {
      case 'employer_name':
      case 'employer':
        return uniqueValues.employers.slice(0, limit || 50);
      case 'case_status':
      case 'status':
        return uniqueValues.statuses;
      case 'job_title':
      case 'jobTitle':
        return uniqueValues.jobTitles.slice(0, limit || 30);
      default:
        return [];
    }
  }, [uniqueValues]);

  //= openspec/changes/improve-mobile-h1b/specs/improve-mobile-h1b/spec.md#requirement-mobile-search
  //# The explorer SHALL show search on the first phone screen and keep its controls within the viewport.
  //= openspec/changes/improve-mobile-h1b/specs/improve-mobile-h1b/spec.md#requirement-honest-results
  //# The explorer SHALL distinguish loading, failed requests and empty matches while preserving the query on retry.
  const [message, setMessage] = useState('');
  const [showStats, setShowStats] = useState(false);
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(getShareableUrl());
      setMessage('Link copied');
    } catch {
      setMessage('Copy the link from your address bar.');
    }
  }

  return (
    <div className="mx-auto max-w-7xl py-5 text-gray-900 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">H-1B employer search</h1>
      <p className="mb-5 mt-2 text-sm text-gray-600">U.S. Department of Labor filings · October 2024–June 2025 (FY2025 Q3)</p>
      <H1BFiltersComponent
        filters={urlFilters}
        onFiltersChange={handleFiltersChange}
        onClearFilters={handleClearFilters}
        getUniqueValues={getUniqueValuesSync}
        loading={loading}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
        <button type="button" className="min-h-10 rounded-md border border-gray-300 bg-white px-3" onClick={copyLink}>Copy link</button>
        <button type="button" className="min-h-10 px-2 underline" disabled={loading} onClick={refresh}>Refresh</button>
        <button type="button" aria-expanded={showStats} className="min-h-10 px-2 underline" onClick={() => setShowStats(!showStats)}>
          Overall statistics
        </button>
        <output>{message}</output>
        {!loading && !error && totalRecords > 0 && (
          <div className="ml-auto">
            <H1BExportButton data={data} filters={urlFilters} totalRecords={totalRecords} onExportAll={exportAllData} />
          </div>
        )}
      </div>
      {showStats && <div className="mb-5"><H1BStatisticsComponent /></div>}
      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-5 text-red-800">
          <p>We couldn’t load these filings. Check your filters or try again.</p>
          <button type="button" onClick={refresh} className="mt-2 font-semibold underline">Retry</button>
        </div>
      )}
      {debouncing && <output className="block py-6 text-center">Preparing search…</output>}
      {loading && !debouncing && <OwlfferLoader mood="searching" message="Loading filings…" className="py-6" />}
      {!loading && !error && paginatedData && (
        <H1BTable data={paginatedData} sortConfig={sortConfig} onSort={handleSort}
          onPageChange={handlePageChange} onPageSizeChange={handlePageSizeChange} />
      )}
      <div className="mt-5 wrap-anywhere"><H1BUrlExamples /></div>
    </div>
  );
}
