import '@testing-library/jest-dom/vitest';
import { createContext, useContext } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, MemoryRouter, Route, Routes } from 'react-router-dom';
import { OpportunityRoute } from '../pages/OpportunityRoute';
import { VerifiedDashboard } from './VerifiedDashboard';
import { SavedJobs } from '../pages/Extension';
import { loadOpportunity, recommendVersion } from '../services/resumeOpportunity';

const Owner = createContext('owner');
const api = vi.hoisted(() => ({ from: vi.fn(), invoke: vi.fn(), saved: vi.fn() }));
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: { id: useContext(Owner) }, loading: false }) }));
vi.mock('../lib/supabase', () => ({ supabase: { from: api.from, functions: { invoke: api.invoke } } }));
vi.mock('../services/resumeVersions', async importOriginal => ({
  ...await importOriginal<typeof import('../services/resumeVersions')>(), loadSavedResumes: api.saved,
}));
vi.mock('../services/cooldowns', () => ({ loadCooldowns: async () => [] }));

const version = { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', name: 'Server', resume_text: 'Java SQL', created_at: '2026-01-01' };
const other = { ...version, id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', name: 'Web', resume_text: 'React' };
const app = { id: 42, user_id: 'owner', job_title: 'Backend', company_name: 'Example', date_applied: '2026-01-01', status: 'applied' };
const confirmation = {
  user_id: 'owner', application_id: app.id, resume_version_id: other.id, event_id: null,
  resume_versions: { ...other, user_id: 'owner' },
};
const bookmark = { ...app, id: 'cccccccc-cccc-cccc-cccc-cccccccccccc', application_id: null, job_url: 'https://example.test/job' };

function result(data: unknown) {
  return {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(),
    range: vi.fn().mockReturnThis(), upsert: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(),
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
    <Route path="/dashboard" element={<VerifiedDashboard />} />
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

it('recommends the skill match ahead of a version containing boilerplate', () => {
  const distracting = { ...other, resume_text: 'competitive benefits equal opportunity employer' };
  const technical = { ...version, resume_text: 'Java Spring Boot SQL' };
  expect(recommendVersion([distracting, technical], 'Required: Java, Spring Boot, SQL, Kafka. We offer competitive benefits. We are an equal opportunity employer.')?.version.id).toBe(version.id);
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
    .mockImplementation(table => table === 'resume_events' ? result([]) : result(null));
  open('/dashboard');
  const buttons = await screen.findAllByRole('button', { name: /Details for/ });
  fireEvent.click(buttons[0]);
  expect(screen.getByRole('link', { name: 'JobGPT for Backend at Example' })).toHaveAttribute('href', '/jobgpt?applicationId=42');
  fireEvent.click(buttons[1]);
  const link = screen.getByRole('link', { name: 'JobGPT for Analyst at Sample Labs' });
  expect(link).toHaveAttribute('href', '/jobgpt?applicationId=73');
  api.from.mockReturnValueOnce(selected);
  fireEvent.click(link);
  expect(await screen.findByRole('heading', { name: 'Analyst · Sample Labs' })).toBeVisible();
  expect(selected.eq).toHaveBeenCalledWith('id', 73);
  expect(selected.eq).toHaveBeenCalledWith('user_id', 'owner');
  expect(screen.getByLabelText('Company Name')).toHaveValue('Sample Labs');
  await waitFor(() => expect(api.from).toHaveBeenCalledWith('profiles'));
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

it('prefers the confirmed submission in JobGPT over the linked draft', async () => {
  const role = { ...app, status: 'interview', company_name: null, company_link: 'Atlas', resume_confirmations: { resume_version_id: other.id } };
  const submitted = result(other);
  api.from.mockReturnValueOnce(result([role]))
    .mockReturnValueOnce(result([confirmation]))
    .mockReturnValueOnce(result(confirmation)).mockReturnValueOnce(result([]))
    .mockReturnValueOnce(result(role))
    .mockReturnValueOnce(result({ description: 'Build services', draft_version_id: version.id }))
    .mockReturnValueOnce(submitted);
  open('/dashboard');
  fireEvent.click(await screen.findByRole('button', { name: /Details for/ }));
  fireEvent.click(await screen.findByRole('link', { name: 'JobGPT for Backend at Atlas' }));
  expect(await screen.findByLabelText(/Include resume version “Web”/)).toBeChecked();
  expect(screen.getByLabelText('Company Name')).toHaveValue('Atlas');
  expect(submitted.eq).toHaveBeenCalledWith('id', other.id);
  expect(screen.getByLabelText(/Your Background/)).toHaveValue(other.resume_text);
  expect(screen.getByText(/Submitted resume · Edits/)).toBeVisible();
  expect(screen.getByText('Build services')).toBeInTheDocument();
  expect(api.invoke).not.toHaveBeenCalled();
});

//= openspec/changes/connect-resume-opportunities/specs/resume-opportunities/spec.md#requirement-confirmed-submission
//# The dashboard SHALL show the confirmed resume text for an application independently of draft links.
it('shows the confirmed text on demand, then asks before replacing it with a new selection', async () => {
  const write = result({ application_id: 42 });
  api.from.mockReturnValueOnce(result([app]))
    .mockReturnValueOnce(result([confirmation]))
    .mockReturnValueOnce(result(confirmation)).mockReturnValueOnce(result([])).mockReturnValueOnce(result({ ...app, resume_confirmations: { resume_version_id: other.id } }))
    .mockReturnValueOnce(result({ description: 'Java SQL', draft_version_id: version.id }))
    .mockReturnValueOnce(result(version)).mockReturnValueOnce(result(null)).mockReturnValueOnce(write);
  open('/dashboard');
  const summary = await screen.findByRole('button', { name: /Details for/ });
  expect(screen.queryByText('React')).toBeNull();
  fireEvent.click(summary);
  expect(await screen.findByText(/No confirmed original file available/)).toBeInTheDocument();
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
  expect(applications.select).toHaveBeenCalledWith(expect.not.stringMatching(/description|resume_text|document/));
  expect(api.from).toHaveBeenNthCalledWith(2, 'resume_confirmations');
  expect(confirmations.eq).toHaveBeenCalledWith('user_id', 'owner');
  finish({ data: null, error: { code: 'PGRST205' } });
  expect(await screen.findByText(/Submitted resumes are temporarily unavailable/)).toBeVisible();
  expect(screen.queryByText('Failed to fetch applications')).toBeNull();
  expect(screen.getByText('Backend')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /Details for/ }));
  expect(screen.getByRole('link', { name: /ResumeGPT for Backend/ })).toHaveAttribute('href', '/resumegpt');
});

//= openspec/changes/improve-resume-workflows/specs/resume-workflows/spec.md#requirement-job-selection
//# ResumeGPT SHALL open owner-scoped opportunities by ID and let users retain, save or discard edits before switching.
it('searches owned jobs, reviews edits, keeps them through history and can discard them', async () => {
  const apps = result(app);
  apps.range.mockReturnValue(result([app]));
  const bookmarks = result(bookmark);
  bookmarks.range.mockReturnValue(result([{ ...bookmark, created_at: '2026-01-02' }]));
  const tables = new Map(Object.entries({
    applications: apps, saved_jobs: bookmarks, profiles: result({ resume_text: 'Base' }),
    resume_versions: result(version), resume_opportunities: result({ description: 'Saved description', draft_version_id: version.id }),
  }));
  api.from.mockImplementation((table: string) => tables.get(table));
  const router = createMemoryRouter([{ path: '/resumegpt', element: <OpportunityRoute tool="resumegpt" /> }],
    { initialEntries: ['/resumegpt'] });
  render(<RouterProvider router={router} />);
  fireEvent.change(await screen.findByDisplayValue('Base'), { target: { value: 'Private edits' } });
  fireEvent.click(screen.getByText('Choose job'));
  const search = screen.getByLabelText('Search jobs');
  await screen.findByText(/Saved job · 2026/);
  expect(apps.is).toHaveBeenCalledWith('deleted_at', null);
  expect(bookmarks.eq).toHaveBeenCalledWith('user_id', 'owner');
  fireEvent.change(search, { target: { value: 'missing' } });
  expect(screen.getByText('No matching jobs')).toBeVisible();
  fireEvent.change(search, { target: { value: 'EXAMPLE' } });
  fireEvent.click(screen.getByText(/Application · 2026/));
  fireEvent.click(screen.getByText('Review and save first'));
  expect(screen.getByRole('region', { name: 'Resume versions' })).toHaveFocus();
  fireEvent.click(screen.getByText('Choose job'));
  fireEvent.click(await screen.findByText(/Application · 2026/));
  fireEvent.click(screen.getByText('Keep edits and switch'));
  await screen.findByDisplayValue('Saved description');
  expect(router.state.location.search).toBe('?applicationId=42');
  expect(screen.getByLabelText('Resume text')).toHaveValue(version.resume_text);
  await act(() => router.navigate(-1));
  await screen.findByDisplayValue('Private edits');
  await act(() => router.navigate(1));
  fireEvent.click(await screen.findByText('Switch job'));
  fireEvent.click(screen.getByText('Freeform comparison'));
  await screen.findByDisplayValue('Private edits');
  fireEvent.click(screen.getByText('Choose job'));
  fireEvent.click(await screen.findByText(/Saved job · 2026/));
  fireEvent.click(screen.getByText('Discard and switch'));
  await screen.findByDisplayValue('Saved description');
  expect(router.state.location.search).toBe('?savedJobId=' + bookmark.id);
  await act(() => router.navigate(-1));
  await screen.findByDisplayValue('Base');
});

it('ignores a late job read after navigating to freeform', async () => {
  const slow = result(app);
  let finish!: () => void;
  slow.single.mockReturnValue(new Promise(resolve => { finish = () => resolve({ data: app }); }));
  api.from.mockReturnValueOnce(slow).mockReturnValue(result({ resume_text: 'Base' }));
  const router = createMemoryRouter([{ path: '/resumegpt', element: <OpportunityRoute tool="resumegpt" /> }],
    { initialEntries: ['/resumegpt?applicationId=42'] });
  render(<RouterProvider router={router} />);
  await act(() => router.navigate('/resumegpt'));
  fireEvent.change(await screen.findByDisplayValue('Base'), { target: { value: 'Still here' } });
  await act(async () => finish());
  expect(screen.getByLabelText('Resume text')).toHaveValue('Still here');
});

//= openspec/changes/improve-resume-workflows/specs/resume-workflows/spec.md#requirement-editable-background
//# JobGPT SHALL prefer explicit, confirmed, draft and profile sources in that order and send edited background only once after consent.
it('requires opt-in for a profile fallback and sends the reviewed edit just once', async () => {
  const profile = result({ resume_text: 'Profile skills' });
  api.from.mockReturnValueOnce(result(app)).mockReturnValueOnce(result({ description: 'Role' })).mockReturnValue(profile);
  open('/jobgpt?applicationId=42');
  const background = await screen.findByDisplayValue('Profile skills');
  expect(profile.eq).toHaveBeenCalledWith('id', 'owner');
  const consent = screen.getByLabelText(/I agree to send/);
  expect(consent).toBeDisabled();
  fireEvent.click(screen.getByLabelText(/Include my saved profile resume/));
  fireEvent.click(consent);
  fireEvent.change(background, { target: { value: 'Reviewed skills' } });
  expect(consent).not.toBeChecked();
  fireEvent.click(consent);
  fireEvent.click(screen.getByRole('button', { name: /General Custom/ }));
  expect(consent).not.toBeChecked();
  expect(screen.getByLabelText(/Your Background/)).toHaveValue('Reviewed skills');
  fireEvent.click(screen.getByRole('button', { name: /Why Company/ }));
  fireEvent.click(consent);
  fireEvent.click(screen.getByText('Generate'));
  await screen.findByText('Generated');
  expect(api.invoke).toHaveBeenCalledWith('jobgpt-prompt', { body: expect.objectContaining({
    input: '', resumeText: 'Reviewed skills',
  }) });
  expect(profile.upsert).not.toHaveBeenCalled();
});

it('prefills a draft when no submission exists and excludes it after clearing', async () => {
  api.from.mockReturnValueOnce(result(app)).mockReturnValueOnce(result({ draft_version_id: version.id })).mockReturnValueOnce(result(version));
  open('/jobgpt?applicationId=42');
  await screen.findByDisplayValue(version.resume_text);
  expect(screen.getByText(/Linked draft · Edits/)).toBeVisible();
  fireEvent.click(screen.getByLabelText(/I agree to send/));
  fireEvent.click(screen.getByText('Clear background'));
  expect(screen.getByLabelText(/I agree to send/)).not.toBeChecked();
  expect(screen.getByLabelText(/Include resume version/)).not.toBeChecked();
  expect(screen.getByLabelText(/Your Background/)).toHaveValue('');
});

it('honors an explicit selection ahead of a submission and fails closed when inaccessible', async () => {
  const record = result({ ...app, resume_confirmations: { resume_version_id: other.id } });
  const requested = result(null);
  api.from.mockReturnValueOnce(record).mockReturnValueOnce(result({})).mockReturnValueOnce(requested);
  open('/jobgpt?applicationId=42&versionId=' + version.id);
  expect(await screen.findByRole('alert')).toHaveTextContent('unavailable');
  expect(requested.eq).toHaveBeenCalledWith('id', version.id);
  expect(requested.eq).toHaveBeenCalledWith('user_id', 'owner');
  expect(api.from).toHaveBeenCalledTimes(3);
  expect(screen.queryByLabelText(/Your Background/)).toBeNull();
});

it('keeps manual text when the profile lookup completes late', async () => {
  const profile = result(null);
  let finish!: () => void;
  profile.maybeSingle.mockReturnValue(new Promise(resolve => { finish = () => resolve({ data: { resume_text: 'Late' } }); }));
  api.from.mockReturnValueOnce(result(app)).mockReturnValueOnce(result({})).mockReturnValue(profile);
  open('/jobgpt?applicationId=42');
  const background = await screen.findByLabelText(/Your Background/);
  fireEvent.change(background, { target: { value: 'Manual skills' } });
  await act(async () => finish());
  expect(background).toHaveValue('Manual skills');
  expect(screen.getByLabelText(/Include my saved profile resume/)).not.toBeChecked();
});

it('keeps a changed bookmark selection only in this workspace until saved', async () => {
  const saved = result(bookmark);
  saved.range.mockReturnValue(result([]));
  const tables = new Map(Object.entries({
    saved_jobs: saved, applications: result([]), profiles: result({ resume_text: 'Base' }),
    resume_versions: result(version), resume_opportunities: result({ description: 'Role', draft_version_id: null }),
  }));
  api.from.mockImplementation((table: string) => tables.get(table));
  const router = createMemoryRouter([{ path: '/resumegpt', element: <OpportunityRoute tool="resumegpt" /> }],
    { initialEntries: ['/resumegpt?savedJobId=' + bookmark.id] });
  render(<RouterProvider router={router} />);
  await screen.findByDisplayValue('Base');
  fireEvent.change(screen.getByLabelText('Load a saved resume'), { target: { value: version.id } });
  fireEvent.click(screen.getByText('Switch job'));
  fireEvent.click(screen.getByText('Freeform comparison'));
  fireEvent.click(screen.getByText('Keep edits and switch'));
  await screen.findByDisplayValue('Base');
  await act(() => router.navigate(-1));
  await screen.findByDisplayValue(version.resume_text);
  expect(screen.getByLabelText('Load a saved resume')).toHaveValue(version.id);
  expect(tables.get('resume_opportunities')?.upsert).not.toHaveBeenCalled();
});

it('retrieves only the confirmed event on demand and fails closed on corrupt bytes', async () => {
  const receipt = { user_id: app.user_id, application_id: app.id, kind: 'employer', version_id: other.id, id: 'receipt', file_name: 'test.pdf', checksum: '0'.repeat(64), occurred_on: '2025-04-01' };
  const bytes = result({ ...receipt, document: '\\x616263' });
  api.from.mockReturnValueOnce(result([app]))
    .mockReturnValueOnce(result([{ ...confirmation, event_id: receipt.id }]))
    .mockReturnValueOnce(result({ ...confirmation, event_id: receipt.id, confirmed_file_event: receipt.id, resume_events: receipt }))
    .mockReturnValueOnce(result([])).mockReturnValueOnce(result({ ...confirmation, event_id: receipt.id, confirmed_file_event: receipt.id }))
    .mockReturnValueOnce(bytes);
  open('/dashboard');
  fireEvent.click(await screen.findByRole('button', { name: /Details for/ }));
  await screen.findByText('React');
  expect(bytes.select).not.toHaveBeenCalled();
  expect(screen.getByText('2025-04-01')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Download original · test.pdf' }));
  await screen.findByText(/Unable to verify or download/);
  expect(bytes.eq).toHaveBeenCalledWith('user_id', app.user_id);
  expect(bytes.eq).toHaveBeenCalledWith('id', receipt.id);
  expect(api.invoke).not.toHaveBeenCalled();
});

function openApplication(choice: typeof other & { rendercv_yaml?: string }) {
  const link = { resume_version_id: version.id };
  const applications = result({ ...app, application_resume_versions: link, resume_confirmations: link });
  applications.range.mockReturnValue(result([app]));
  const jobs = result(bookmark);
  jobs.range.mockReturnValue(result([{ ...bookmark, created_at: '2026-02-01' }]));
  const versions = result(version);
  versions.eq.mockImplementation((key, value) => {
    if (key === 'id') return result(value === choice.id ? choice : version);
    return versions;
  });
  const tables = new Map(Object.entries({
    applications, saved_jobs: jobs, resume_versions: versions, profiles: result({ resume_text: 'Profile' }),
    resume_opportunities: result({ description: 'Original', draft_version_id: version.id }),
    application_resume_versions: result(null), resume_confirmations: result(null),
  }));
  api.from.mockImplementation((table: string) => tables.get(table));
  api.saved.mockResolvedValue({ versions: [choice, version], applications: [app], links: [{ ...link, application_id: app.id }] });
  const router = createMemoryRouter([{ path: '/resumegpt', element: <OpportunityRoute tool="resumegpt" /> }],
    { initialEntries: ['/resumegpt?applicationId=42'] });
  const workspace = (owner: string) => <Owner.Provider value={owner}><RouterProvider router={router} /></Owner.Provider>;
  const view = render(workspace('owner'));
  return { router, tables, switchOwner: () => view.rerender(workspace('another-owner')) };
}

async function chooseSavedJob() {
  fireEvent.click(screen.getByText('Switch job'));
  fireEvent.click(await screen.findByText(/Saved job · 2026/));
}

//= openspec/changes/improve-resume-workflows/specs/resume-workflows/spec.md#requirement-job-selection
//# ResumeGPT SHALL open owner-scoped opportunities by ID and let users retain, save or discard edits before switching.
it.each([
  { ...other, rendercv_yaml: undefined },
  { ...other, resume_text: version.resume_text, rendercv_yaml: undefined },
  { ...other, rendercv_yaml: 'cv:\n  name: React\n' },
])('keeps the application selection with the description across saved job navigation ($resume_text, $rendercv_yaml)', async choice => {
  const { router, tables } = openApplication(choice);
  await screen.findByDisplayValue(version.name);
  fireEvent.change(screen.getByLabelText('Load a saved resume'), { target: { value: choice.id } });
  fireEvent.change(screen.getByLabelText('Job description'), { target: { value: 'Edited' } });
  await chooseSavedJob();
  fireEvent.click(screen.getByLabelText('Close job picker'));
  expect(router.state.location.search).toBe('?applicationId=42');
  expect(screen.getByLabelText('Load a saved resume')).toHaveValue(choice.id);
  expect(screen.getByLabelText('Job description')).toHaveValue('Edited');
  await chooseSavedJob();
  fireEvent.click(screen.getByText('Keep edits and switch'));
  await screen.findByDisplayValue(version.name);
  expect(screen.getByLabelText('Job description')).toHaveValue('Original');
  expect(router.state.location.search).toBe('?savedJobId=' + bookmark.id);
  expect(screen.getByLabelText('Load a saved resume')).toHaveValue(version.id);
  await act(() => router.navigate(-1));
  await screen.findByDisplayValue(choice.name);
  expect(screen.getByLabelText('Job description')).toHaveValue('Edited');
  expect(screen.getByLabelText('Load a saved resume')).toHaveValue(choice.id);
  expect(screen.getByText(/Another version is confirmed/)).toBeVisible();
  expect(screen.getByText(/Linked to application · Server/)).toBeVisible();
  if (choice.rendercv_yaml) {
    expect(screen.getByLabelText('RenderCV YAML source')).toHaveValue(choice.rendercv_yaml);
  } else {
    expect(screen.getByLabelText('Resume text')).toHaveValue(choice.resume_text);
  }
  await chooseSavedJob();
  fireEvent.click(screen.getByText('Discard and switch'));
  await screen.findByDisplayValue('Original');
  expect(router.state.location.search).toBe('?savedJobId=' + bookmark.id);
  await act(() => router.navigate(-1));
  await screen.findByDisplayValue(version.name);
  expect(screen.getByLabelText('Job description')).toHaveValue('Original');
  expect(screen.getByLabelText('Resume text')).toHaveValue(version.resume_text);
  for (const query of tables.values()) expect(query.upsert).not.toHaveBeenCalled();
});

it('retains a selection alone across history but clears it and the description when accounts change', async () => {
  const { router, switchOwner, tables } = openApplication(other);
  await screen.findByDisplayValue(version.name);
  fireEvent.change(screen.getByLabelText('Load a saved resume'), { target: { value: other.id } });
  await act(() => router.navigate('/resumegpt?savedJobId=' + bookmark.id));
  await screen.findByDisplayValue(version.name);
  await act(() => router.navigate(-1));
  await screen.findByDisplayValue(other.name);
  fireEvent.change(screen.getByLabelText('Job description'), { target: { value: 'Private' } });
  await act(() => router.navigate(1));
  await screen.findByDisplayValue(version.name);
  switchOwner();
  await waitFor(() => expect(tables.get('saved_jobs')?.eq).toHaveBeenCalledWith('user_id', 'another-owner'));
  await act(() => router.navigate(-1));
  await screen.findByDisplayValue(version.name);
  expect(screen.getByLabelText('Job description')).toHaveValue('Original');
  expect(screen.getByLabelText('Resume text')).toHaveValue(version.resume_text);
});
