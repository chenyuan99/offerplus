import { useState, useEffect, useEffectEvent, useCallback, useMemo, useRef } from 'react';
import { H1BFilters, H1BRecord, PaginatedData, SortConfig } from '../types/h1b';
import { H1BNativeFilterService, H1BFilterOptions } from '../services/h1bNativeFilterService';

interface UseH1BNativeFiltersOptions {
  initialFilters?: Partial<H1BFilters>;
  initialPageSize?: number;
  autoFetch?: boolean;
  debounceMs?: number;
}

interface UseH1BNativeFiltersReturn {
  // Data
  data: H1BRecord[];
  paginatedData: PaginatedData<H1BRecord> | null;
  uniqueValues: {
    employers: string[];
    statuses: string[];
    jobTitles: string[];
  };

  // State
  loading: boolean;
  debouncing: boolean;
  error: string | null;
  filters: H1BFilters;

  // Pagination
  currentPage: number;
  pageSize: number;
  totalPages: number;
  totalRecords: number;

  // Sorting
  sortConfig: SortConfig;

  // Actions
  updateFilters: (newFilters: Partial<H1BFilters>) => void;
  clearFilters: () => void;
  setPage: (page: number) => void;
  setPageSize: (size: number) => void;
  setSort: (column: string, direction: 'asc' | 'desc') => void;
  refresh: () => Promise<void>;
  exportAllData: () => Promise<H1BRecord[]>;

  // Utilities
  getUniqueValues: (field: string, limit?: number) => Promise<string[]>;
}

/**
 * Hook for H1B data filtering using native Supabase queries
 * Provides efficient server-side filtering, pagination, and statistics
 */
export function useH1BNativeFilters(options: UseH1BNativeFiltersOptions = {}): UseH1BNativeFiltersReturn {
  const {
    initialFilters = {},
    initialPageSize = 20,
    autoFetch = true,
    debounceMs = 300
  } = options;

  // State
  const [paginatedData, setPaginatedData] = useState<PaginatedData<H1BRecord> | null>(null);
  const request = useRef(0);
  const [uniqueValues, setUniqueValues] = useState({
    employers: [] as string[],
    statuses: [] as string[],
    jobTitles: [] as string[]
  });
  //= openspec/changes/animate-search-loading/specs/search-loading/spec.md#requirement-pending-searches
  //# Job postings, companies, company details, internships and H-1B filings SHALL label pending requests immediately and delay the searching pose for at least 250 milliseconds.
  const [phase, setPhase] = useState<'idle' | 'debouncing' | 'fetching'>(autoFetch ? 'fetching' : 'idle');
  const [error, setError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPageSize);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [sortConfig, setSortConfig] = useState<SortConfig>({
    column: 'id',
    direction: 'desc'
  });

  // Filters state
  const [filters, setFilters] = useState<H1BFilters>(() => ({
    employer: '',
    status: '',
    jobTitle: '',
    minSalary: null,
    maxSalary: null,
    searchTerm: '',
    ...initialFilters
  }));

  // Fetch filtered data
  const fetchData = useCallback(async (
    filtersToUse: Partial<H1BFilters> = filters,
    page: number = currentPage,
    size: number = pageSize,
    sort: SortConfig = sortConfig
  ) => {
    clearTimeout(timer.current);
    const id = ++request.current;
    try {
      setPhase('fetching');
      setError(null);

      // Validate filters
      const validation = H1BNativeFilterService.validateFilters(filtersToUse);
      if (!validation.valid) {
        throw new Error(`Invalid filters: ${validation.errors.join(', ')}`);
      }

      const options: H1BFilterOptions = {
        pageSize: size,
        pageNumber: page,
        sortBy: sort.column || 'id',
        sortOrder: sort.direction
      };

      const result = await H1BNativeFilterService.getFilteredApplications(filtersToUse, options);
      if (id === request.current) setPaginatedData(result);
    } catch (err) {
      if (id !== request.current) return;
      setPaginatedData(null);
      setError(err instanceof Error ? err.message : 'Could not load filings');
    } finally {
      if (id === request.current) setPhase('idle');
    }
  }, [filters, currentPage, pageSize, sortConfig]);

  // Debounced fetch for filter changes
  const debouncedFetch = useCallback((
    filtersToUse: Partial<H1BFilters>,
    page: number = 1,
    size: number = pageSize,
    sort: SortConfig = sortConfig
  ) => {
    clearTimeout(timer.current);
    request.current++;
    setPhase('debouncing');
    setError(null);
    timer.current = setTimeout(() => { void fetchData(filtersToUse, page, size, sort); }, debounceMs);
  }, [debounceMs, fetchData, pageSize, sortConfig]);

  // Load unique values for dropdowns
  const loadUniqueValues = useCallback(async () => {
    try {
      const [employers, statuses, jobTitles] = await Promise.all([
        H1BNativeFilterService.getUniqueEmployers(50),
        H1BNativeFilterService.getUniqueStatuses(),
        H1BNativeFilterService.getUniqueJobTitles(30)
      ]);

      setUniqueValues({
        employers,
        statuses,
        jobTitles
      });
    } catch (err) {
      console.error('Error loading unique values:', err);
    }
  }, []);

  // Update filters
  const updateFilters = useCallback((newFilters: Partial<H1BFilters>) => {
    const updatedFilters = { ...filters, ...newFilters };
    setFilters(updatedFilters);
    setCurrentPage(1); // Reset to first page
    debouncedFetch(updatedFilters, 1, pageSize, sortConfig);
  }, [filters, debouncedFetch, pageSize, sortConfig]);

  // Clear filters
  const clearFilters = useCallback(() => {
    const clearedFilters: H1BFilters = {
      employer: '',
      status: '',
      jobTitle: '',
      minSalary: null,
      maxSalary: null,
      searchTerm: ''
    };
    setFilters(clearedFilters);
    setCurrentPage(1);
    fetchData(clearedFilters, 1, pageSize);
  }, [fetchData, pageSize]);

  // Set page
  const setPage = useCallback((page: number) => {
    setCurrentPage(page);
    fetchData(filters, page, pageSize, sortConfig);
  }, [fetchData, filters, pageSize, sortConfig]);

  // Set page size
  const setPageSizeHandler = useCallback((size: number) => {
    setPageSize(size);
    setCurrentPage(1);
    fetchData(filters, 1, size, sortConfig);
  }, [fetchData, filters, sortConfig]);

  // Set sort
  const setSort = useCallback((column: string, direction: 'asc' | 'desc') => {
    const newSortConfig = { column, direction };
    setSortConfig(newSortConfig);
    setCurrentPage(1); // Reset to first page when sorting
    fetchData(filters, 1, pageSize, newSortConfig);
  }, [fetchData, filters, pageSize]);

  // Refresh data
  const refresh = useCallback(async () => {
    await fetchData(filters, currentPage, pageSize, sortConfig);
    await loadUniqueValues();
  }, [fetchData, loadUniqueValues, filters, currentPage, pageSize, sortConfig]);

  // Get unique values for any field
  const getUniqueValues = useCallback(async (field: string, limit?: number): Promise<string[]> => {
    try {
      return await H1BNativeFilterService.getUniqueValues(field, limit);
    } catch (error) {
      console.error(`Error fetching unique values for ${field}:`, error);
      return [];
    }
  }, []);

  // Export all filtered data
  const exportAllData = useCallback(async (): Promise<H1BRecord[]> => {
    try {
      console.log('Exporting all filtered data with current filters:', filters);
      return await H1BNativeFilterService.exportAllFilteredData(filters);
    } catch (error) {
      console.error('Export failed:', error);
      throw error;
    }
  }, [filters]);

  // Computed values
  const data = useMemo(() => paginatedData?.data || [], [paginatedData]);
  const totalPages = useMemo(() => paginatedData?.totalPages || 0, [paginatedData]);
  const totalRecords = useMemo(() => paginatedData?.totalRecords || 0, [paginatedData]);

  // Filter changes already schedule a fetch. Only initialize on mount.
  const initialize = useEffectEvent(() => {
    if (autoFetch) {
      void fetchData();
      void loadUniqueValues();
    }
  });
  useEffect(() => {
    const initialRequest = request.current;
    queueMicrotask(() => {
      if (request.current === initialRequest) initialize();
    });
    return () => {
      clearTimeout(timer.current);
      request.current += 1;
    };
  }, []);

  return {
    // Data
    data,
    paginatedData,
    uniqueValues,

    // State
    loading: phase !== 'idle',
    debouncing: phase === 'debouncing',
    error,
    filters,

    // Pagination
    currentPage,
    pageSize,
    totalPages,
    totalRecords,

    // Sorting
    sortConfig,

    // Actions
    updateFilters,
    clearFilters,
    setPage,
    setPageSize: setPageSizeHandler,
    setSort,
    refresh,
    exportAllData,

    // Utilities
    getUniqueValues
  };
}

/**
 * Simplified hook for just getting unique values
 */
export function useH1BUniqueValues() {
  const [uniqueValues, setUniqueValues] = useState({
    employers: [] as string[],
    statuses: [] as string[],
    jobTitles: [] as string[]
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadValues = async () => {
      try {
        setLoading(true);
        setError(null);

        const [employers, statuses, jobTitles] = await Promise.all([
          H1BNativeFilterService.getUniqueEmployers(50),
          H1BNativeFilterService.getUniqueStatuses(),
          H1BNativeFilterService.getUniqueJobTitles(30)
        ]);

        setUniqueValues({
          employers,
          statuses,
          jobTitles
        });
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Failed to load unique values';
        setError(errorMessage);
        console.error('Error loading unique values:', err);
      } finally {
        setLoading(false);
      }
    };

    void loadValues();
  }, []);

  return {
    uniqueValues,
    loading,
    error
  };
}