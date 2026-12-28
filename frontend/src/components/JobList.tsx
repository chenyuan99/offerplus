import React from 'react';
import { JobApplication } from '../types';
import { FileText, Building2, MapPin, Briefcase } from 'lucide-react';
import { getStatusStyle } from '../lib/applicationStatus';

interface JobListProps {
  jobs: JobApplication[];
  onSelectJob: (job: JobApplication) => void;
}

export function JobList({ jobs, onSelectJob }: Readonly<JobListProps>) {
  return (
    <div className="overflow-auto h-[calc(100vh-12rem)]">
      {jobs.map((job) => (
        <div
          key={job.id}
          onClick={() => onSelectJob(job)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelectJob(job);
            }
          }}
          role="button"
          tabIndex={0}
          aria-label={`Select job: ${job.role || 'Untitled Role'} at ${job.company}`}
          className="bg-white p-4 rounded-lg shadow-sm mb-3 hover:shadow-md transition-shadow cursor-pointer focus:outline-hidden focus:ring-2 focus:ring-blue-500"
        >
          <div className="flex justify-between items-start">
            <div>
              <h3 className="font-semibold text-lg text-gray-900">{job.role || 'Untitled Role'}</h3>
              <div className="flex items-center gap-2 text-gray-600 mt-1">
                <Building2 size={16} />
                <span>{job.company}</span>
              </div>
              {job.location && (
                <div className="flex items-center gap-2 text-gray-600 mt-1">
                  <MapPin size={16} />
                  <span>{job.location}</span>
                </div>
              )}
              {job.industry && (
                <div className="flex items-center gap-2 text-gray-600 mt-1">
                  <Briefcase size={16} />
                  <span>{job.industry}</span>
                </div>
              )}
            </div>
            <div className="flex flex-col items-end">
              <span className={`px-3 py-1 rounded-full text-sm ${getStatusStyle(job.status).className}`}>
                {getStatusStyle(job.status).label}
              </span>
              <span className="text-sm text-gray-500 mt-2">{job.process}</span>
            </div>
          </div>
          {job.notes && (
            <div className="flex items-center gap-2 mt-2 text-gray-500">
              <FileText size={16} />
              <span className="text-sm truncate">{job.notes}</span>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
