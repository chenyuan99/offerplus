import { OwlfferLoader } from '../OwlfferLoader';
import { Owlffer } from '../Owlffer';
import { useState, useRef, useEffect } from 'react';
import { H1BRecord, SortConfig, PaginatedData } from '../../types/h1b';

interface H1BTableProps {
  data: PaginatedData<H1BRecord>;
  sortConfig: SortConfig;
  onSort: (column: string, direction: 'asc' | 'desc') => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  loading?: boolean;
}

//= openspec/changes/integrate-owlffer-discovery/specs/discovery-feedback/spec.md#requirement-search-results
//# Company, job and H-1B searches SHALL pair empty results with a searching pose and withhold the empty message on loading or failure.
export function H1BTable({
  data,
  sortConfig,
  onSort,
  onPageChange,
  onPageSizeChange,
  loading = false
}: Readonly<H1BTableProps>) {
  const [selectedRecord, setSelectedRecord] = useState<H1BRecord | null>(null);

  const details = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = details.current;
    if (!dialog || !selectedRecord) return;
    dialog.showModal();
    return () => dialog.close();
  }, [selectedRecord]);

  function sortOrder(key: string) {
    if (sortConfig.column !== key) return undefined;
    return sortConfig.direction === 'asc' ? 'ascending' : 'descending';
  }

  const handleSort = (column: string) => {
    const direction = sortConfig.column === column && sortConfig.direction === 'asc' ? 'desc' : 'asc';
    onSort(column, direction);
  };

  const formatCurrency = (amount: number | null | undefined) => {
    if (amount == null) return 'N/A';
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(amount);
  };

  const formatDate = (dateString: string | null | undefined) => {
    if (!dateString) return 'N/A';
    try {
      return new Date(dateString).toLocaleDateString('en-US', {
        timeZone: 'UTC',
        year: 'numeric',
        month: 'short',
        day: 'numeric'
      });
    } catch {
      return 'N/A';
    }
  };

  const getStatusBadgeClass = (status: string) => {
    switch (status?.toLowerCase()) {
      case 'certified':
        return 'bg-green-100 text-green-800';
      case 'denied':
        return 'bg-red-100 text-red-800';
      case 'withdrawn':
        return 'bg-yellow-100 text-yellow-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const getSortIcon = (column: string) => {
    if (sortConfig.column !== column) {
      return (
        <svg aria-hidden="true" className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
        </svg>
      );
    }

    return sortConfig.direction === 'asc' ? (
      <svg aria-hidden="true" className="w-4 h-4 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
      </svg>
    ) : (
      <svg aria-hidden="true" className="w-4 h-4 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
      </svg>
    );
  };

  //= openspec/changes/animate-search-loading/specs/search-loading/spec.md#requirement-pending-searches
  //# Job postings, companies, company details, internships and H-1B filings SHALL label pending requests immediately and delay the searching pose for at least 250 milliseconds.
  if (loading) {
    return (
      <div className="bg-white rounded-lg shadow-xs border border-gray-200 overflow-hidden">
        <OwlfferLoader mood="searching" message="Loading filings…" className="p-8" />
      </div>
    );
  }

  //= openspec/changes/animate-search-loading/specs/search-loading/spec.md#requirement-search-completion
  //# Company, job and filing searches SHALL show the empty message without replaying the searching animation immediately after a visible loader.
  if (data.data.length === 0) {
    return (
      <div className="bg-white rounded-lg shadow-xs border border-gray-200 overflow-hidden">
        <div className="p-8 text-center">
          <div className="flex justify-center"><Owlffer mood="searching" size={72} /></div>
          <h3 className="mt-2 text-sm font-medium text-gray-900">No applications found</h3>
          <p className="mt-1 text-sm text-gray-500">Try adjusting your filters to see more results.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-lg shadow-xs border border-gray-200 overflow-hidden">
      {/* Table */}
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              {[
                ['case_number', 'Case Number'], ['employer_name', 'Employer'], ['job_title', 'Job Title'],
                ['case_status', 'Status'], ['wage_rate_of_pay_from', 'Salary'], ['', 'Location'],
                ['decision_date', 'Decision Date'],
              ].map(([key, label]) => (
                <th key={label} scope="col" className="px-4 py-3 text-left text-xs font-medium text-gray-600"
                  aria-sort={sortOrder(key)}>
                  {key ? (
                    <button type="button" className="flex items-center gap-1 whitespace-nowrap py-1" onClick={() => handleSort(key)}>
                      {label} {getSortIcon(key)}
                    </button>
                  ) : label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {data.data.map((record) => (
              <tr
                key={record.case_number}
                className="hover:bg-gray-50 cursor-pointer"
                onClick={() => setSelectedRecord(record)}
              >
                <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                  <button type="button" className="text-[#861F41] underline" onClick={event => {
                    event.stopPropagation();
                    setSelectedRecord(record);
                  }}>{record.case_number}</button>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                  <div className="max-w-xs truncate" title={record.employer_name}>
                    {record.employer_name}
                  </div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                  <div className="max-w-xs truncate" title={record.job_title}>
                    {record.job_title}
                  </div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${getStatusBadgeClass(record.case_status)}`}>
                    {record.case_status}
                  </span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                  {formatCurrency(record.wage_rate_of_pay_from)}
                  {record.wage_unit_of_pay && <span> / {record.wage_unit_of_pay}</span>}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                  {record.worksite_city && record.worksite_state
                    ? `${record.worksite_city}, ${record.worksite_state}`
                    : record.worksite_city || record.worksite_state || 'N/A'}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                  {formatDate(record.decision_date)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="bg-white px-4 py-3 flex items-center justify-between border-t border-gray-200 sm:px-6">
        <div className="min-w-0 flex-1 flex flex-wrap gap-3 justify-between items-center">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-gray-700">Show</span>
            <select
              aria-label="Results per page" value={data.pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="border border-gray-300 rounded-sm px-2 py-1 text-sm"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
            <span className="text-sm text-gray-700">
              of {data.totalRecords.toLocaleString()} results
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => onPageChange(data.currentPage - 1)}
              disabled={!data.hasPreviousPage}
              className="relative inline-flex items-center px-2 py-2 rounded-l-md border border-gray-300 bg-white text-sm font-medium text-gray-500 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Previous
            </button>
            
            <span className="text-sm text-gray-700">
              Page {data.currentPage} of {data.totalPages}
            </span>

            <button
              onClick={() => onPageChange(data.currentPage + 1)}
              disabled={!data.hasNextPage}
              className="relative inline-flex items-center px-2 py-2 rounded-r-md border border-gray-300 bg-white text-sm font-medium text-gray-500 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Modal for detailed view */}
      {selectedRecord && (
        <dialog ref={details} aria-label="Application details" onCancel={() => setSelectedRecord(null)}
          className="m-auto max-h-[85dvh] w-11/12 max-w-2xl overflow-y-auto rounded-lg bg-white text-gray-900 backdrop:bg-gray-600/50">
          <div className="p-5 wrap-anywhere">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-medium text-gray-900">Application Details</h3>
              <button
                aria-label="Close application details"
                onClick={() => setSelectedRecord(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                <svg aria-hidden="true" className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              <div>
                <strong>Case Number:</strong> {selectedRecord.case_number}
              </div>
              <div>
                <strong>Status:</strong> 
                <span className={`ml-2 inline-flex px-2 py-1 text-xs font-semibold rounded-full ${getStatusBadgeClass(selectedRecord.case_status)}`}>
                  {selectedRecord.case_status}
                </span>
              </div>
              <div>
                <strong>Employer:</strong> {selectedRecord.employer_name}
              </div>
              <div>
                <strong>Job Title:</strong> {selectedRecord.job_title}
              </div>
              <div>
                <strong>Salary:</strong> {formatCurrency(selectedRecord.wage_rate_of_pay_from)}
              </div>
              <div>
                <strong>Wage Unit:</strong> {selectedRecord.wage_unit_of_pay || 'N/A'}
              </div>
              <div>
                <strong>Work Location:</strong> {
                  selectedRecord.worksite_city && selectedRecord.worksite_state
                    ? `${selectedRecord.worksite_city}, ${selectedRecord.worksite_state}`
                    : 'N/A'
                }
              </div>
              <div>
                <strong>Decision Date:</strong> {formatDate(selectedRecord.decision_date)}
              </div>
              <div>
                <strong>Begin Date:</strong> {formatDate(selectedRecord.begin_date)}
              </div>
              <div>
                <strong>End Date:</strong> {formatDate(selectedRecord.end_date)}
              </div>
              <div>
                <strong>Full Time:</strong> {selectedRecord.full_time_position || 'N/A'}
              </div>
              <div>
                <strong>SOC Code:</strong> {selectedRecord.soc_code || 'N/A'}
              </div>
            </div>
          </div>
        </dialog>
      )}
    </div>
  );
}
