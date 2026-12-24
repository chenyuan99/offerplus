import '@testing-library/jest-dom/vitest';
import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { OpportunityRoute } from '../pages/OpportunityRoute';
import { Dashboard } from '../pages/Dashboard';
import { SavedJobs } from '../pages/Extension';
import { loadOpportunity, recommendVersion } from '../services/resumeOpportunity';

const api = vi.hoisted(() => ({ from: vi.fn(), invoke: vi.fn(), saved: vi.fn() }));
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'owner' }, loading: false }) }));
vi.mock('../lib/supabase', () => ({ supabase: { from: api.from, functions: { invoke: api.invoke } } }));
vi.mock('../services/resumeVersions', async importOriginal => ({
  ...await importOriginal<typeof import('../services/resumeVersions')>(), loadSavedResumes: api.saved,
}));
vi.mock('../components/CooldownTracker', () => ({ CooldownTracker: () => null }));

const version = { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', name: 'Server', resume_text: 'Java SQL', created_at: '2026-01-01' };
const other = { ...version, id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', name: 'Web', resume_text: 'React' };
const app = { id: 42, user_id: 'owner', job_title: 'Backend', company_name: 'Example', date_applied: '2026-01-01', status: 'applied' };
const bookmark = { ...app, id: 'cccccccc-cccc-cccc-cccc-cccccccccccc', application_id: null, job_url: 'https://example.test/job' };

function result(data: unknown) {
  return {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(),
    upsert: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data }), single: vi.fn().mockResolvedValue({ data }),
    then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data }).then(resolve),
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  api.saved.mockResolvedValue({ versions: [other, version], applications: [app], links: [] });
  api.invoke.mockResolvedValue({ data: { response: 'Generated', model: 'gpt-4o-mini', mode: 'why_company' } });
});

function open(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/dashboard" element={<Dashboard />} />
    <Route path="/saved-jobs" element={<SavedJobs />} />
    <Route path="/resumegpt" element={<OpportunityRoute tool="resumegpt" />} />
    <Route path="/jobgpt" element={<OpportunityRoute tool="jobgpt" />} />
  </Routes></MemoryRouter>);
}

//= openspec/changes/connect-resume-opportunities/specs/resume-opportunities/spec.md#requirement-opportunity-context
//# Each application and saved job SHALL open an owner-scoped ResumeGPT workspace with an explicitly saved job description.
//= openspec/changes/connect-resume-opportunities/specs/resume-opportunities/spec.md#requirement-version-advice
//# ResumeGPT SHALL recommend the most textually similar saved version locally without replacing the draft.
it('opens a bookmark, ranks locally without changing profile text and saves the selected version and description', async () => {
  const context = result(null);
  api.from.mockImplementation((table: string) => table === 'profiles' ? result({ resume_text: 'Profile' }) : context);
  api.from.mockReturnValueOnce(result([bookmark])).mockReturnValueOnce(result(bookmark));
  open('/saved-jobs');
  fireEvent.click(await screen.findByText('Open in ResumeGPT'));
  await screen.findByDisplayValue('Profile');
  fireEvent.change(screen.getByLabelText('Job description'), { target: { value: 'Java SQL' } });
  expect(screen.getByLabelText('Resume text')).toHaveValue('Profile');
  fireEvent.click(await screen.findByText('Use recommended version'));
  expect(screen.getByLabelText('Resume text')).toHaveValue(version.resume_text);
  expect(screen.queryByText('Link selected version')).toBeNull();
  expect(screen.queryByText(/Confirm I submitted/)).toBeNull();
  fireEvent.click(screen.getByText('Save description and version to job'));
  await screen.findByText('Job is up to date');
  expect(context.upsert).toHaveBeenCalledWith({
    user_id: 'owner', saved_job_id: bookmark.id, description: 'Java SQL', draft_version_id: version.id,
  }, { onConflict: 'saved_job_id' });
  expect(api.invoke).not.toHaveBeenCalled();
});

it('restores a saved description after the extension links the bookmark to an application', async () => {
  const query = result(app);
  api.from.mockReturnValueOnce(query).mockReturnValueOnce(result(null))
    .mockReturnValueOnce(result(bookmark)).mockReturnValueOnce(result({ description: 'Java SQL', draft_version_id: version.id }));
  const job = await loadOpportunity('owner', new URLSearchParams('applicationId=42'));
  expect(job).toMatchObject({ applicationId: 42, description: 'Java SQL', draftId: version.id });
  expect(query.eq).toHaveBeenCalledWith('user_id', 'owner');
  expect(query.is).toHaveBeenCalledWith('deleted_at', null);
});

it('rejects ambiguous and inaccessible jobs and never recommends unrelated versions', async () => {
  expect(recommendVersion([other], 'C++')).toBeNull();
  expect(recommendVersion([other, version], 'Java React SQL')?.version.id).toBe(version.id);
  await expect(loadOpportunity('owner', new URLSearchParams('applicationId=1&savedJobId=a'))).rejects.toThrow();
  expect(api.from).not.toHaveBeenCalled();
  api.from.mockReturnValue(result(null));
  open('/resumegpt?applicationId=1');
  expect(await screen.findByRole('alert')).toHaveTextContent('unavailable');
  expect(screen.queryByLabelText('Resume text')).toBeNull();
});

//= openspec/changes/connect-resume-opportunities/specs/resume-opportunities/spec.md#requirement-jobgpt-handoff
//# JobGPT SHALL accept the selected opportunity and saved version by ID and require consent before sending their text.
it('carries IDs only and sends job details and the reviewed version only with fresh consent', async () => {
  api.from.mockImplementation((table: string) => {
    if (table === 'applications') return result(app);
    if (table === 'resume_versions') return result(version);
    if (table === 'profiles') return result({ resume_text: 'Base resume' });
    return result({ description: 'Java SQL', draft_version_id: version.id });
  });
  open('/resumegpt?applicationId=42');
  const link = await screen.findByText(/Continue in JobGPT/);
  expect(link).toHaveAttribute('href', '/jobgpt?applicationId=42&versionId=' + version.id);
  fireEvent.click(link);
  expect(await screen.findByLabelText('Company Name')).toHaveValue('Example');
  const include = screen.getByLabelText(/Include resume version/);
  expect(include).toBeChecked();
  const consent = screen.getByLabelText(/I agree to send/);
  fireEvent.click(consent);
  fireEvent.click(include);
  expect(consent).not.toBeChecked();
  fireEvent.click(include);
  expect(screen.getByText('Generate')).toBeDisabled();
  expect(api.invoke).not.toHaveBeenCalled();
  fireEvent.click(consent);
  fireEvent.click(screen.getByText('Generate'));
  await screen.findByText('Generated');
  expect(api.invoke).toHaveBeenCalledWith('jobgpt-prompt', { body: expect.objectContaining({
    consent: true, resumeText: 'Java SQL', companyName: 'Example', employer: 'Example', jobTitle: 'Backend', jobDescription: 'Java SQL',
  }) });
});

//= openspec/changes/connect-resume-opportunities/specs/resume-opportunities/spec.md#requirement-dashboard-jobgpt
//# Each dashboard application SHALL open JobGPT by application ID without requiring a saved resume or job description.
it('opens the chosen dashboard application without a resume and waits for consent', async () => {
  const role = { ...app, id: 73, job_title: 'Analyst', company_name: null, company_link: 'jobs.lever.co/sample-labs?private=1' };
  const selected = result(role);
  api.from.mockReturnValueOnce(result([app, role])).mockReturnValueOnce(result([]))
    .mockReturnValueOnce(selected).mockReturnValue(result(null));
  open('/dashboard');
  const link = await screen.findByRole('link', { name: 'JobGPT for Analyst at Sample Labs' });
  expect(link).toHaveAttribute('href', '/jobgpt?applicationId=73');
  expect(screen.getByRole('link', { name: 'JobGPT for Backend at Example' })).toHaveAttribute('href', '/jobgpt?applicationId=42');
  fireEvent.click(link);
  expect(await screen.findByRole('heading', { name: 'Analyst · Sample Labs' })).toBeVisible();
  expect(selected.eq).toHaveBeenCalledWith('id', 73);
  expect(selected.eq).toHaveBeenCalledWith('user_id', 'owner');
  expect(screen.getByLabelText('Company Name')).toHaveValue('Sample Labs');
  expect(api.from).not.toHaveBeenCalledWith('profiles');
  expect(api.from).not.toHaveBeenCalledWith('resume_versions');
  fireEvent.change(screen.getByLabelText(/Your Background/), { target: { value: 'Data analysis' } });
  expect(screen.getByText('Generate')).toBeDisabled();
  expect(api.invoke).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText(/I agree to send/));
  fireEvent.click(screen.getByText('Generate'));
  await screen.findByText('Generated');
  expect(api.invoke).toHaveBeenCalledWith('jobgpt-prompt', { body: expect.objectContaining({
    consent: true, input: 'Data analysis', resumeText: undefined, employer: 'Sample Labs', jobTitle: 'Analyst', jobDescription: '',
  }) });
});

it('opens the linked draft in JobGPT without substituting the confirmed submission', async () => {
  const role = { ...app, status: 'interview', company_name: null, company_link: 'Atlas', resume_confirmations: { resume_version_id: other.id } };
  const draft = result(version);
  api.from.mockReturnValueOnce(result([role]))
    .mockReturnValueOnce(result([{ application_id: app.id, resume_versions: other }]))
    .mockReturnValueOnce(result(role))
    .mockReturnValueOnce(result({ description: 'Build services', draft_version_id: version.id }))
    .mockReturnValueOnce(draft);
  open('/dashboard');
  fireEvent.click(await screen.findByRole('link', { name: 'JobGPT for Backend at Atlas' }));
  expect(await screen.findByLabelText(/Include resume version “Server”/)).toBeChecked();
  expect(screen.getByLabelText('Company Name')).toHaveValue('Atlas');
  expect(draft.eq).toHaveBeenCalledWith('id', version.id);
  expect(screen.getByText('Build services')).toBeInTheDocument();
  expect(api.invoke).not.toHaveBeenCalled();
});

//= openspec/changes/connect-resume-opportunities/specs/resume-opportunities/spec.md#requirement-confirmed-submission
//# The dashboard SHALL show the confirmed resume text for an application independently of draft links.
it('shows the confirmed text on demand, then asks before replacing it with a new selection', async () => {
  const write = result({ application_id: 42 });
  api.from.mockReturnValueOnce(result([app]))
    .mockReturnValueOnce(result([{ application_id: app.id, resume_versions: other }]))
    .mockReturnValueOnce(result(other)).mockReturnValueOnce(result({ ...app, resume_confirmations: { resume_version_id: other.id } }))
    .mockReturnValueOnce(result({ description: 'Java SQL', draft_version_id: version.id }))
    .mockReturnValueOnce(result(version)).mockReturnValueOnce(result(null)).mockReturnValueOnce(write);
  open('/dashboard');
  const summary = await screen.findByText(/Submitted resume · Web/);
  expect(screen.queryByText('React')).toBeNull();
  fireEvent.click(summary);
  await screen.findByText('React');
  expect(screen.getByText(/Use this version in JobGPT/)).toHaveAttribute('href', '/jobgpt?applicationId=42&versionId=' + other.id);
  fireEvent.click(screen.getByRole('link', { name: /ResumeGPT for Backend/ }));
  vi.stubGlobal('confirm', vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true));
  const button = await screen.findByText('Confirm I submitted this version');
  fireEvent.click(button);
  expect(write.upsert).not.toHaveBeenCalled();
  fireEvent.click(button);
  await waitFor(() => expect(write.upsert).toHaveBeenCalledWith({
    user_id: 'owner', application_id: 42, resume_version_id: version.id,
  }, { onConflict: 'application_id' }));
  expect(await screen.findByText(/This version is confirmed/)).toBeInTheDocument();
  vi.unstubAllGlobals();
});

it('keeps applications usable while confirmations load and when the resume migration is missing', async () => {
  const applications = result([app]);
  let finish!: (value: unknown) => void;
  const pending = new Promise(resolve => { finish = resolve; });
  const confirmations = result(null);
  confirmations.eq.mockReturnValue(pending);
  api.from.mockReturnValueOnce(applications).mockReturnValueOnce(confirmations);
  open('/dashboard');
  expect(await screen.findByRole('button', { name: 'Edit Backend at Example' })).toBeVisible();
  expect(applications.select).toHaveBeenCalledWith('*');
  expect(api.from).toHaveBeenNthCalledWith(2, 'resume_confirmations');
  expect(confirmations.eq).toHaveBeenCalledWith('user_id', 'owner');
  finish({ data: null, error: { code: 'PGRST205' } });
  expect(await screen.findByText(/Submitted resumes are temporarily unavailable/)).toBeVisible();
  expect(screen.queryByText('Failed to fetch applications')).toBeNull();
  expect(screen.getByText('Backend')).toBeVisible();
  expect(screen.getByRole('link', { name: /ResumeGPT for Backend/ })).toHaveAttribute('href', '/resumegpt');
});
