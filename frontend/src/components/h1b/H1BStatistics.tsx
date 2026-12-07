import type { H1BFilters } from '../../types/h1b';
import { useH1BStatistics } from '../../hooks/useH1BStatistics';

interface H1BStatisticsProps {
  filters?: Partial<H1BFilters>;
  enableCache?: boolean;
  onError?: (error: string) => void;
}

export function H1BStatisticsComponent({ 
  filters, 
  enableCache = true, 
  onError 
}: Readonly<H1BStatisticsProps>) {
  const { statistics, loading, error, refresh } = useH1BStatistics({
    filters,
    enableCache
  });

  // Handle errors
  if (error && onError) {
    onError(error);
  }
  if (loading || !statistics) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-6">
        {['total', 'approved', 'salary', 'employers'].map(metric => (
          <div key={metric} className="bg-white rounded-lg shadow-xs border border-gray-200 p-6">
            <div className="animate-pulse">
              <div className="h-4 bg-gray-200 rounded-sm w-3/4 mb-2"></div>
              <div className="h-8 bg-gray-200 rounded-sm w-1/2"></div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  };

  const formatNumber = (num: number) => {
    return new Intl.NumberFormat('en-US').format(num);
  };

  return (
    <div className="space-y-4">
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4">
          <div className="flex items-center">
            <svg aria-hidden="true" className="w-5 h-5 text-red-400 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <p className="text-sm text-red-700">
              Error loading statistics: {error}
            </p>
            <button
              onClick={refresh}
              className="ml-auto text-sm text-red-600 hover:text-red-800 underline"
            >
              Retry
            </button>
          </div>
        </div>
      )}
      
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-6">
      {/* Total Applications */}
      <div className="bg-white rounded-lg shadow-xs border border-gray-200 p-6">
        <div className="flex items-center">
          <div className="shrink-0">
            <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center">
              <svg aria-hidden="true" className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
          </div>
          <div className="ml-4">
            <p className="text-sm font-medium text-gray-600 uppercase tracking-wide">Total Applications</p>
            <p className="text-2xl font-bold text-gray-900">{formatNumber(statistics.totalApplications)}</p>
          </div>
        </div>
      </div>

      {/* Average Salary */}
      <div className="bg-white rounded-lg shadow-xs border border-gray-200 p-6">
        <div className="flex items-center">
          <div className="shrink-0">
            <div className="w-8 h-8 bg-green-100 rounded-lg flex items-center justify-center">
              <svg aria-hidden="true" className="w-5 h-5 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1" />
              </svg>
            </div>
          </div>
          <div className="ml-4">
            <p className="text-sm font-medium text-gray-600 uppercase tracking-wide">Average Salary</p>
            <p className="text-2xl font-bold text-gray-900">{formatCurrency(statistics.averageSalary)}</p>
          </div>
        </div>
      </div>

      {/* Certification Rate */}
      <div className="bg-white rounded-lg shadow-xs border border-gray-200 p-6">
        <div className="flex items-center">
          <div className="shrink-0">
            <div className="w-8 h-8 bg-yellow-100 rounded-lg flex items-center justify-center">
              <svg aria-hidden="true" className="w-5 h-5 text-yellow-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
          </div>
          <div className="ml-4">
            <p className="text-sm font-medium text-gray-600 uppercase tracking-wide">Certification Rate</p>
            <p className="text-2xl font-bold text-gray-900">{statistics.certificationRate}%</p>
          </div>
        </div>
      </div>

      {/* Top Employer */}
      <div className="bg-white rounded-lg shadow-xs border border-gray-200 p-6">
        <div className="flex items-center">
          <div className="shrink-0">
            <div className="w-8 h-8 bg-purple-100 rounded-lg flex items-center justify-center">
              <svg aria-hidden="true" className="w-5 h-5 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-4m-5 0H9m0 0H5m0 0h2M7 7h10M7 11h10M7 15h10" />
              </svg>
            </div>
          </div>
          <div className="ml-4">
            <p className="text-sm font-medium text-gray-600 uppercase tracking-wide">Top Employer</p>
            <p className="text-lg font-bold text-gray-900 truncate" title={statistics.topEmployers[0]?.name || 'N/A'}>
              {statistics.topEmployers[0]?.name || 'N/A'}
            </p>
            {statistics.topEmployers[0] && (
              <p className="text-sm text-gray-500">{formatNumber(statistics.topEmployers[0].count)} applications</p>
            )}
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}