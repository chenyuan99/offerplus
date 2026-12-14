import { OwlfferLoader } from '../components/OwlfferLoader';
import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { CompanyLogo } from '../components/CompanyLogo';
import { website } from '../utils/applicationTracker';
import { getCompanyDomain } from '../utils/companyLogo';

interface ApplicationRecord {
  id: number;
  company_name: string;
  job_title: string;
  status: string;
  job_link?: string;
}

//= openspec/changes/add-referral-manager/specs/referral-manager/spec.md#requirement-entry-points
//# Company and application actions SHALL open the referral manager with employer context.
export function CompanyDetail() {
  const { companyName } = useParams<{ companyName: string }>();
  const [applications, setApplications] = useState<ApplicationRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadApplications = async () => {
      if (!companyName) return;

      try {
        setIsLoading(true);
        setError(null);

        const { data, error: fetchError } = await supabase
          .from('applications')
          .select('id, company_name, job_title, status, job_link')
          .eq('company_name', companyName);

        if (fetchError) throw fetchError;

        setApplications((data || []) as ApplicationRecord[]);
      } catch (error) {
        console.error('Error loading applications:', error);
        setError('Failed to load applications. Please try again later.');
      } finally {
        setIsLoading(false);
      }
    };

    void loadApplications();
  }, [companyName]);

  //= openspec/changes/animate-search-loading/specs/search-loading/spec.md#requirement-pending-searches
  //# Job postings, companies, company details, internships and H-1B filings SHALL label pending requests immediately and delay the searching pose for at least 250 milliseconds.
  if (companyName && isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <OwlfferLoader mood="searching" message="Loading company details…" size="large" />
      </div>
    );
  }

  if (!companyName) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <AlertCircle className="h-12 w-12 text-gray-400 mx-auto mb-4" />
          <p className="text-gray-600">Company not found</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 py-8 sm:py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {error && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg flex items-start">
            <AlertCircle className="h-5 w-5 text-red-600 mr-3 shrink-0 mt-0.5" />
            <p className="text-red-800">{error}</p>
          </div>
        )}

        <div className="mb-8">
          <div className="flex items-center space-x-4 mb-6">
            <CompanyLogo companyName={companyName} size={64} />
            <div>
              <h1 className="text-4xl font-bold text-gray-900">{companyName}</h1>
              <a
                href={`https://${getCompanyDomain(companyName)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#861F41] hover:text-[#621531] transition-colors"
              >
                Visit Website
              </a>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link
              to="/add-application"
              className="inline-flex items-center px-4 py-2 bg-[#861F41] text-white rounded-md hover:bg-[#621531] transition-colors font-medium"
            >
              Add New Application
            </Link>
            <Link
              to="/referrals"
              state={{ employer: companyName }}
              className="inline-flex items-center px-4 py-2 border border-gray-300 bg-white text-gray-700 rounded-md hover:bg-gray-50 transition-colors font-medium"
            >
              Request Referral
            </Link>
          </div>
        </div>

        <div className="bg-white rounded-lg shadow-sm overflow-hidden">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                  Outcome
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                  Job Title
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                  Link
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {applications.map((application) => (
                <tr key={application.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium
                        ${application.status === 'rejected'
                          ? 'bg-red-100 text-red-800'
                          : application.status === 'offer'
                          ? 'bg-green-100 text-green-800'
                          : 'bg-blue-100 text-blue-800'
                        }`}
                    >
                      {application.status}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {application.job_title}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    {website(application.job_link) && (
                      <a
                        href={application.job_link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#861F41] hover:text-[#621531] transition-colors font-medium"
                      >
                        View
                      </a>
                    )}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm space-x-2">
                    <Link
                      to={`/edit/${application.id}`}
                      className="text-[#861F41] hover:text-[#621531] transition-colors font-medium"
                    >
                      Edit
                    </Link>
                    <Link
                      to="/referrals"
                      state={{ employer: companyName, applicationId: application.id }}
                      className="text-[#861F41] hover:underline"
                    >
                      Referral
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
