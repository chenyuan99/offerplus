import { CaptureResume, associate } from '../career/Capture';
import React, { useState } from 'react';
import { applicationsService } from '../services/api';
import type { ApplicationInsert } from '../types/supabase';
import { useNavigate } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';

import { stages, today } from '../utils/applicationTracker';

interface ApplicationFormProps {
  onSuccess?: () => void;
}

//= openspec/changes/align-application-dashboard/specs/align-application-dashboard/spec.md#requirement-application-capture
//# The web form SHALL save the chosen application date and optional job and company URLs.
export function ApplicationForm({ onSuccess }: Readonly<ApplicationFormProps>) {
  const navigate = useNavigate();
  const [resume,setResume]=useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formData, setFormData] = useState<ApplicationInsert>(() => ({
    date_applied: today(),
    job_link: '',
    company_link: '',
    company_name: '',
    job_title: '',
    status: 'applied',
    notes: ''
  }));

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const created = await applicationsService.create(formData);
      const path=resume ? '/resumegpt?applicationId='+created.id : '';
      if(resume==='tailor') { navigate(path); return; }
      if(resume) {
        try { await associate(created.user_id,created.id,resume); }
        catch { navigate(path+'&versionId='+encodeURIComponent(resume),{state:{linkFailed:true}}); return; }
      }
      if (onSuccess) {
        onSuccess();
      } else {
        navigate('/dashboard', { state: { notice: created.status === 'rejected' ? null : 'saved' } });
      }
    } catch (err) {
      setError('Failed to create application. Please try again.');
      console.error('Error creating application:', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="grid grid-cols-1 gap-6">
        <div>
          <label htmlFor="company_name" className="block text-sm font-medium text-gray-700 mb-1">
            Company Name *
          </label>
          <input
            type="text"
            name="company_name"
            id="company_name"
            required
            value={formData.company_name}
            onChange={handleChange}
            className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#861F41] focus:border-[#861F41] sm:text-sm"
          />
        </div>

        <div>
          <label htmlFor="job_title" className="block text-sm font-medium text-gray-700 mb-1">
            Job Title *
          </label>
          <input
            type="text"
            name="job_title"
            id="job_title"
            required
            value={formData.job_title}
            onChange={handleChange}
            className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#861F41] focus:border-[#861F41] sm:text-sm"
          />
        </div>

        <div>
          <label htmlFor="status" className="block text-sm font-medium text-gray-700 mb-1">
            Status *
          </label>
          <select
            name="status"
            id="status"
            required
            value={formData.status}
            onChange={handleChange}
            className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#861F41] focus:border-[#861F41] sm:text-sm"
          >
            {Object.entries(stages).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="date_applied" className="block text-sm font-medium text-gray-700">Applied on *</label>
          <input required type="date" id="date_applied" name="date_applied" value={formData.date_applied}
            onChange={handleChange} className="mt-1 w-full min-w-0 rounded-md border border-gray-300 px-3 py-2" />
        </div>
        {(['job_link', 'company_link'] as const).map(name => (
          <div key={name}>
            <label htmlFor={name} className="block text-sm font-medium text-gray-700">
              {name === 'job_link' ? 'Job posting URL' : 'Company website'} (optional)
            </label>
            <input type="url" id={name} name={name} value={formData[name]} onChange={handleChange}
              pattern="https?://.+" placeholder="https://" title="Use an http or https URL"
              className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2" />
          </div>
        ))}

        <div>
          <CaptureResume select={setResume}/>
          <label htmlFor="notes" className="block text-sm font-medium text-gray-700 mb-1">
            Notes
          </label>
          <textarea
            name="notes"
            id="notes"
            rows={3}
            value={formData.notes || ''}
            onChange={handleChange}
            className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#861F41] focus:border-[#861F41] sm:text-sm"
          />
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-lg flex items-start">
          <AlertCircle className="h-5 w-5 text-red-600 mr-3 shrink-0 mt-0.5" />
          <p className="text-red-800">{error}</p>
        </div>
      )}

      <div className="pt-6 border-t border-gray-200 flex flex-wrap justify-end gap-3">
        <button
          type="button"
          onClick={() => window.history.back()}
          className="rounded-md border border-gray-300 bg-white py-2 px-4 text-sm font-medium text-gray-700 shadow-xs hover:bg-gray-50 focus:outline-hidden focus:ring-2 focus:ring-[#861F41] focus:ring-offset-2 transition-colors"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={loading}
          className="inline-flex justify-center rounded-md border border-transparent bg-[#861F41] py-2 px-4 text-sm font-medium text-white shadow-xs hover:bg-[#621531] focus:outline-hidden focus:ring-2 focus:ring-[#861F41] focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {loading ? 'Creating...' : 'Create Application'}
        </button>
      </div>
    </form>
  );
}
