import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import type { ApplicationStatus } from '../types/supabase';
import { BrowserRouter } from 'react-router-dom';
import { useState } from 'react';
import { ApplicationDetailLayout, ApplicationRow } from './Dashboard';
import { ApplicationSummaryHeading } from '../components/ApplicationSummary';
import { getStatusStyle } from '../lib/applicationStatus';

const meta = {
  title: 'Pages/Layouts',
  parameters: {
    layout: 'fullscreen',
  },
  decorators: [
    (Story) => (
      <BrowserRouter>
        <Story />
      </BrowserRouter>
    ),
  ],
  tags: ['autodocs'],
} satisfies Meta;

export default meta;
type Story = StoryObj;

function DashboardNavigation() {
  return (
    <nav className="bg-white shadow-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between h-16">
          <div className="flex items-center">
            <span className="text-2xl font-bold text-[#861F41]">OfferPlus</span>
          </div>
          <div className="flex items-center space-x-4">
            <a href="/dashboard" className="px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
              Dashboard
            </a>
            <a href="/add-application" className="px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
              Add Application
            </a>
            <a href="/profile" className="px-3 py-2 text-sm font-medium text-white bg-[#861F41] rounded-md hover:bg-[#621531]">
              Profile
            </a>
          </div>
        </div>
      </div>
    </nav>
  );
}

export const LoginLayout: Story = {
  render: () => (
    <div className="min-h-screen bg-gray-50 flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <h1 className="text-center text-4xl font-bold text-[#861F41] mb-2">OfferPlus</h1>
        <h2 className="mt-6 text-center text-3xl font-extrabold text-gray-900">
          Sign in to your account
        </h2>
        <p className="mt-2 text-center text-sm text-gray-600">
          Or{' '}
          <a href="/register" className="font-medium text-[#861F41] hover:text-[#621531]">
            create a new account
          </a>
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-4 shadow-sm sm:rounded-lg sm:px-10">
          <div className="space-y-6">
            <div>
              <label htmlFor="loginlayout-email-address" className="block text-sm font-medium text-gray-700">Email address</label>
              <input id="loginlayout-email-address"
                type="email"
                className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-xs focus:outline-hidden focus:ring-[#861F41] focus:border-[#861F41]"
                placeholder="you@example.com"
              />
            </div>
            <div>
              <label htmlFor="loginlayout-password" className="block text-sm font-medium text-gray-700">Password</label>
              <input id="loginlayout-password"
                type="password"
                className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-xs focus:outline-hidden focus:ring-[#861F41] focus:border-[#861F41]"
                placeholder="••••••••"
              />
            </div>
            <button className="w-full flex justify-center py-2 px-4 border border-transparent rounded-md shadow-xs text-sm font-medium text-white bg-[#861F41] hover:bg-[#621531]">
              Sign in
            </button>
          </div>
        </div>
      </div>
    </div>
  ),
};

export const RegisterLayout: Story = {
  render: () => (
    <div className="min-h-screen bg-gray-50 flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <h1 className="text-center text-4xl font-bold text-[#861F41] mb-2">OfferPlus</h1>
        <h2 className="mt-6 text-center text-3xl font-extrabold text-gray-900">
          Create a new account
        </h2>
        <p className="mt-2 text-center text-sm text-gray-600">
          Or{' '}
          <a href="/login" className="font-medium text-[#861F41] hover:text-[#621531]">
            sign in to your existing account
          </a>
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-4 shadow-sm sm:rounded-lg sm:px-10">
          <div className="space-y-6">
            <div>
              <label htmlFor="registerlayout-email-address" className="block text-sm font-medium text-gray-700">Email address</label>
              <input id="registerlayout-email-address"
                type="email"
                className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-xs focus:outline-hidden focus:ring-[#861F41] focus:border-[#861F41]"
                placeholder="you@example.com"
              />
            </div>
            <div>
              <label htmlFor="registerlayout-password" className="block text-sm font-medium text-gray-700">Password</label>
              <input id="registerlayout-password"
                type="password"
                className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-xs focus:outline-hidden focus:ring-[#861F41] focus:border-[#861F41]"
                placeholder="••••••••"
              />
            </div>
            <div>
              <label htmlFor="registerlayout-confirm-password" className="block text-sm font-medium text-gray-700">Confirm Password</label>
              <input id="registerlayout-confirm-password"
                type="password"
                className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-xs focus:outline-hidden focus:ring-[#861F41] focus:border-[#861F41]"
                placeholder="••••••••"
              />
            </div>
            <button className="w-full flex justify-center py-2 px-4 border border-transparent rounded-md shadow-xs text-sm font-medium text-white bg-[#861F41] hover:bg-[#621531]">
              Create Account
            </button>
          </div>
        </div>
      </div>
    </div>
  ),
};

type DetailState = 'closed' | 'open' | 'loading' | 'unavailable' | 'unlinked';

function DashboardExample({ state }: Readonly<{ state: DetailState }>) {
  const [expanded, setExpanded] = useState(state !== 'closed');
  const [editing, setEditing] = useState(false);
  const user_id = 'synthetic';
  const app = {
    id: 1, user_id, company_name: 'Northwind Labs', job_title: 'Platform Engineer', status: 'interview' as const,
    company_link: '', job_link: 'https://example.test/role', date_applied: '2026-02-11', created_at: '', updated_at: '',
    application_resume_versions: state === 'unlinked' ? null : { resume_versions: { user_id, id: 'draft', name: 'March draft' } },
    resume_confirmations: ['unlinked', 'unavailable'].includes(state) ? null : {
      application_id: 1, event_id: null, resume_versions: { user_id, id: 'sent', name: 'February submission' },
    },
  };
  return (
    <main className="min-h-screen bg-gray-50 p-4 sm:p-8">
      <h1 className="mb-4 text-2xl font-bold">Applications</h1>
      <ApplicationSummaryHeading />
      <ul className="rounded-lg bg-white shadow-sm">
        <ApplicationRow app={app} tone={getStatusStyle(app.status).className} cooldowns={[]} restoring={null}
          resumeUnavailable={state === 'unavailable'} edit={() => setEditing(true)} expanded={expanded} onToggle={() => setExpanded(!expanded)}>
          <ApplicationDetailLayout app={app} resumeUnavailable={state === 'unavailable'} description={{ value: '', error: '' }}>
            {state === 'loading' && <p role="status">Loading submitted resume…</p>}
            {state === 'unavailable' && <p role="alert">Unable to load this resume. Reopen details to retry.</p>}
            {state === 'unlinked' && <p>No recorded submissions.</p>}
            {['closed', 'open'].includes(state) && <>
              <h4 className="font-semibold">Submitted resume text</h4>
              <p>Platform engineer building reliable services.</p>
              <h4 className="font-semibold">Submission activity</h4>
              <p>2026-02-11 · employer · Portal</p>
            </>}
          </ApplicationDetailLayout>
        </ApplicationRow>
      </ul>
      {editing && <p role="status">Edit Platform Engineer at Northwind Labs</p>}
    </main>
  );
}

export const DashboardLayout: Story = {
  render: () => <DashboardExample state="closed" />,
  play: ({ canvasElement }) => canvasElement.querySelector<HTMLButtonElement>('button[aria-expanded]')?.focus(),
};
export const ApplicationOpen: Story = { render: () => <DashboardExample state="open" /> };
export const ApplicationLoading: Story = { render: () => <DashboardExample state="loading" /> };
export const ApplicationUnavailable: Story = { render: () => <DashboardExample state="unavailable" /> };
export const ApplicationUnlinked: Story = { render: () => <DashboardExample state="unlinked" /> };

const examples = ['applied', 'interview', 'oa', 'in_progress', 'vo', 'rejected', 'offer', 'accepted', 'applied', 'rejected'] as const;
const edit = fn();

function CompactList() {
  const [selected, select] = useState<number | null>(null);
  return (
    <main className="mx-auto max-w-7xl bg-white px-4 lg:px-8">
      <ApplicationSummaryHeading />
      <ul className="divide-y divide-gray-200">
        {examples.map((status, i) => (
          <CompactExample key={i} id={i + 1} status={status} expanded={selected === i}
            onToggle={() => select(selected === i ? null : i)} />
        ))}
      </ul>
    </main>
  );
}

export const CompactApplications: Story = { render: () => <CompactList /> };

function CompactExample({ id, status, expanded, onToggle }: Readonly<{
  id: number; status: ApplicationStatus; expanded: boolean; onToggle: () => void;
}>) {
  const app = {
    id, status, user_id: 'example', created_at: '', updated_at: '', company_link: '', job_link: '',
    company_name: 'Studio ' + id, job_title: 'Platform engineer', date_applied: '2026-11-01',
    resume_opportunities: id % 2 ? { application_id: id } : null,
    resume_confirmations: id === 4 ? null : {
      application_id: id, event_id: null, resume_versions: { id: 'v2', user_id: 'example', name: 'Systems v2' },
    },
  };
  return (
    <ApplicationRow app={app} tone={getStatusStyle(status).className} cooldowns={[]} restoring={null}
      expanded={expanded} onToggle={onToggle} edit={edit}>
      <ApplicationDetailLayout app={app} resumeUnavailable={false} description={{ value: id % 2 ? 'Sample role' : '', error: '' }}>
        <p>No recorded submissions.</p>
      </ApplicationDetailLayout>
    </ApplicationRow>
  );
}

export const EmptyDashboard: Story = {
  render: () => (
    <div className="min-h-screen bg-gray-50">
      <DashboardNavigation />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="text-center">
          <h2 className="text-3xl font-bold text-gray-900 mb-4">No applications yet</h2>
          <p className="text-gray-600 mb-8">Start tracking your job applications to see them appear here</p>
          <button className="px-6 py-3 bg-[#861F41] text-white rounded-lg hover:bg-[#621531] font-medium">
            Add Your First Application
          </button>
        </div>
      </div>
    </div>
  ),
};
