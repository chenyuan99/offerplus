import React, { useState, useEffect } from 'react';
import { CompanyCombobox } from '../components/CompanyCombobox';
import { OwlfferLoader } from '../components/OwlfferLoader';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { ApplicationStatus } from '../types/supabase';
import { stages, today, website } from '../utils/applicationTracker';

//= openspec/changes/integrate-owlffer-web/specs/website-mascot/spec.md#requirement-save-feedback
//# The tracker SHALL acknowledge a successful new application with a wink and show a dismissible celebration only on a confirmed edit into offer status.
//= openspec/changes/integrate-owlffer-milestones/specs/transition-feedback/spec.md#requirement-web-transitions
//# The web tracker SHALL show discovery, acceptance or encouragement once for a confirmed status change to interview, accepted or rejected respectively.
//= openspec/changes/animate-workspace-loading/specs/workspace-loading/spec.md#requirement-record-loading
//# Saved jobs and the application editor SHALL pair an immediate label with a delayed waiting owl during the initial fetch and remove both on success or failure.
//= openspec/changes/lazy-load-application-companies/specs/application-company-suggestions/spec.md#requirement-editing-a-company
//# Edit Application SHALL show the saved company, load suggestions only on interaction and allow saving a selected, typed or blank name.
export function EditApplication() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [originalStatus, setOriginalStatus] = useState<ApplicationStatus | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    job_title: '',
    company_name: '',
    job_link: '',
    company_link: '',
    status: 'applied' as ApplicationStatus,
    date_applied: today(),
    notes: ''
  });

  useEffect(() => {
    let active = true;
    const fetchApplication = async () => {
      setLoading(true);
      setOriginalStatus(null);
      setError(null);
      if (!id) return;

      try {
        const { data, error } = await supabase
          .from('applications')
          .select('*')
          .eq('id', id)
          .single();

        if (!active) return;
        if (error) throw error;
        setOriginalStatus(data.status);

        const company = website(data.company_link);
        const importedName = company ? undefined : data.company_link;
        setFormData({
          job_title: data.job_title || '',
          company_name: data.company_name || importedName || '',
          job_link: data.job_link || '',
          company_link: company ? data.company_link : '',
          status: data.status || 'applied',
          date_applied: data.date_applied ? data.date_applied.slice(0, 10) : today(),
          notes: data.notes || ''
        });
      } catch (err) {
        console.error('Error fetching application:', err);
        if (active) setError('Failed to load application');
      } finally {
        if (active) setLoading(false);
      }
    };

    void fetchApplication();
    return () => { active = false; };
  }, [id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !originalStatus || saving) return;

    try {
      setSaving(true);
      setError(null);

      const { data, error } = await supabase
        .from('applications')
        .update({
          ...formData,
          updated_at: new Date().toISOString()
        })
        .eq('id', id)
        .eq('status', originalStatus)
        .select('status')
        .maybeSingle();

      if (error) throw error;
      if (data?.status !== formData.status) {
        setError('The application changed. Reload and review it before saving again.');
        return;
      }

      const notice = originalStatus === data.status ? null : data.status;
      navigate('/dashboard', { state: { notice } });
    } catch (err) {
      console.error('Error updating application:', err);
      setError('Failed to update application');
    } finally {
      setSaving(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  if (loading) {
    return <OwlfferLoader mood="waiting" message="Loading application…" className="container mx-auto px-4 py-8" />;
  }

  return (
    <div className="container mx-auto px-4 py-8 max-w-3xl">
      <div className="mb-6">
        <button
          onClick={() => navigate(-1)}
          className="flex items-center text-gray-600 hover:text-gray-900 mb-4"
        >
          <ArrowLeft className="h-4 w-4 mr-1" /> Back to Dashboard
        </button>
        <h1 className="text-2xl font-bold text-gray-900">Edit Application</h1>
      </div>

      {error && (
        <div className="bg-red-50 border-l-4 border-red-400 p-4 mb-6">
          <div className="flex">
            <div className="shrink-0">
              <svg aria-hidden="true" className="h-5 w-5 text-red-400" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
              </svg>
            </div>
            <div className="ml-3">
              <p className="text-sm text-red-700">{error}</p>
            </div>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white shadow-sm rounded-lg p-6">
        <div className="grid grid-cols-1 gap-6">
          <div>
            <label htmlFor="job_title" className="block text-sm font-medium text-gray-700 mb-1">
              Job Title *
            </label>
            <input
              type="text"
              id="job_title"
              name="job_title"
              required
              value={formData.job_title}
              onChange={handleChange}
              className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#861F41] focus:border-[#861F41] sm:text-sm"
            />
          </div>

          <div>
            <label htmlFor="company_name" className="block text-sm font-medium text-gray-700 mb-1">
              Company Name
            </label>
            <CompanyCombobox
              value={formData.company_name}
              required={false}
              onChange={company_name => setFormData(prev => ({ ...prev, company_name }))}
            />
          </div>

          <div>
            <label htmlFor="job_link" className="block text-sm font-medium text-gray-700 mb-1">
              Job Posting URL
            </label>
            <input
              type="url" pattern="https?://.+" title="Use an http or https URL"
              id="job_link"
              name="job_link"
              value={formData.job_link}
              onChange={handleChange}
              className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#861F41] focus:border-[#861F41] sm:text-sm"
            />
          </div>

          <div>
            <label htmlFor="company_link" className="block text-sm font-medium text-gray-700 mb-1">
              Company Website
            </label>
            <input
              type="url" pattern="https?://.+" title="Use an http or https URL"
              id="company_link"
              name="company_link"
              value={formData.company_link}
              onChange={handleChange}
              className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#861F41] focus:border-[#861F41] sm:text-sm"
            />
          </div>

          <div>
            <label htmlFor="status" className="block text-sm font-medium text-gray-700 mb-1">
              Status *
            </label>
            <select
              id="status"
              name="status"
              required
              value={formData.status}
              onChange={handleChange}
              className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#861F41] focus:border-[#861F41] sm:text-sm"
            >
              {Object.entries(stages).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="date_applied" className="block text-sm font-medium text-gray-700 mb-1">
              Date Applied *
            </label>
            <input
              type="date"
              id="date_applied"
              name="date_applied"
              required
              value={formData.date_applied}
              onChange={handleChange}
              className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#861F41] focus:border-[#861F41] sm:text-sm"
            />
          </div>

          <div>
            <label htmlFor="notes" className="block text-sm font-medium text-gray-700 mb-1">
              Notes
            </label>
            <textarea
              id="notes"
              name="notes"
              rows={4}
              value={formData.notes}
              onChange={handleChange}
              className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#861F41] focus:border-[#861F41] sm:text-sm"
            />
          </div>
        </div>

        <div className="mt-6 flex justify-end space-x-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="rounded-md border border-gray-300 bg-white py-2 px-4 text-sm font-medium text-gray-700 shadow-xs hover:bg-gray-50 focus:outline-hidden focus:ring-2 focus:ring-[#861F41] focus:ring-offset-2 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !originalStatus}
            className="inline-flex justify-center rounded-md border border-transparent bg-[#861F41] py-2 px-4 text-sm font-medium text-white shadow-xs hover:bg-[#621531] focus:outline-hidden focus:ring-2 focus:ring-[#861F41] focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  );
}

export default EditApplication;
