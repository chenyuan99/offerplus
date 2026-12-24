import '@testing-library/jest-dom/vitest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const mocks = vi.hoisted(() => ({
  user: { id: 'owner-a' } as { id: string } | null,
  profile: vi.fn(),
  from: vi.fn(),
  select: vi.fn(),
  upsert: vi.fn(),
  single: vi.fn(),
  eq: vi.fn(),
  invoke: vi.fn(),
  loadSavedResumes: vi.fn(),
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
}));

vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ user: mocks.user, loading: false }),
}));
vi.mock('../lib/supabase', () => ({
  supabase: {
    from: mocks.from,
    functions: { invoke: mocks.invoke },
    auth: { getSession: mocks.getSession, onAuthStateChange: mocks.onAuthStateChange },
  },
}));
vi.mock('../services/resumeVersions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/resumeVersions')>();
  return { ...actual, loadSavedResumes: mocks.loadSavedResumes };
});

import { ResumeGPT } from '../pages/ResumeGPT';
import { Navbar } from '../components/Navbar';

function typeText(label: string, text: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value: text } });
}

function runAnalysis(resume = 'Built Spark pipelines with Java', job = 'Spark Java Python') {
  typeText('Resume text', resume);
  typeText('Job description', job);
  fireEvent.click(screen.getByRole('button', { name: 'Analyze match' }));
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.user = { id: 'owner-a' };
  mocks.profile.mockResolvedValue({ data: null, error: null });
  mocks.from.mockReturnValue({ select: mocks.select, upsert: mocks.upsert });
  mocks.upsert.mockReturnValue({ select: () => ({ single: mocks.single }) });
  mocks.single.mockResolvedValue({ data: { id: 'owner-a' }, error: null });
  mocks.select.mockReturnValue({ eq: mocks.eq });
  mocks.eq.mockReturnValue({ maybeSingle: mocks.profile, select: () => ({ single: mocks.single }) });
  mocks.loadSavedResumes.mockResolvedValue({
    versions: [{ id: 'version-a', name: 'Backend', resume_text: 'Java Spark', created_at: '2026-12-07' }],
    applications: [],
    links: [],
  });
  mocks.getSession.mockResolvedValue({ data: { session: { user: { id: 'owner-a', email: 'example@example.test' } } } });
  mocks.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } });
});

//= openspec/changes/integrate-resumegpt/specs/resume-analysis/spec.md#requirement-resume-analysis-workspace
//# The system SHALL provide an authenticated ResumeGPT workspace that accepts resume and job description text, displays the analysis, and offers optional user-initiated evidence-based tailoring guidance.
describe('ResumeGPT workspace', () => {
  it('shows the protected workspace only to an authenticated account', () => {
    mocks.user = null;
    render(<ResumeGPT />);
    expect(screen.getByText('Sign in to use ResumeGPT.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Resume text')).not.toBeInTheDocument();
    expect(mocks.from).not.toHaveBeenCalled();
  });

  //= openspec/changes/integrate-owlffer-web/specs/website-mascot/spec.md#requirement-ai-feedback
  //# JobGPT and ResumeGPT SHALL show the curious owl during generation and ResumeGPT SHALL show discovery alongside local match results.
  it('loads the current owner profile and analyzes inputs with no AI request', async () => {
    mocks.profile.mockResolvedValue({ data: { resume_text: 'Built Spark pipelines with Java' }, error: null });
    render(<ResumeGPT />);
    await screen.findByDisplayValue('Built Spark pipelines with Java');
    expect(mocks.from).toHaveBeenCalledWith('profiles');
    expect(mocks.eq).toHaveBeenCalledWith('id', 'owner-a');
    typeText('Job description', 'Spark Java Python');
    fireEvent.click(screen.getByRole('button', { name: 'Analyze match' }));
    const results = screen.getByRole('region', { name: 'Resume match results' });
    expect(results.querySelector('[data-owlffer="discovery"]')).toBeInTheDocument();
    expect(document.querySelector('[data-owlffer="curious"]')).toBeNull();
    expect(within(results).getByText('spark')).toBeInTheDocument();
    expect(within(results).getByText('python')).toBeInTheDocument();
    expect(within(results).getByText(/not hiring probabilities/)).toBeInTheDocument();
    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it('moves from the editors to results and versions without losing either draft', async () => {
    render(<ResumeGPT />);
    await screen.findByRole('option', { name: 'Backend' });
    runAnalysis('Built SQL services', 'SQL and Java');
    const resume = screen.getByLabelText('Resume text');
    const job = screen.getByLabelText('Job description');
    expect(resume).toHaveAccessibleDescription('18 / 20,000 characters');
    expect(job).toHaveAccessibleDescription('12 / 20,000 characters');
    const results = screen.getByRole('region', { name: 'Resume match results' });
    expect(results).toHaveFocus();
    expect(screen.getByRole('region', { name: 'Resume and job description' }).nextElementSibling).toBe(results);
    fireEvent.click(screen.getByRole('button', { name: 'Edit resume' }));
    expect(resume).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Saved versions' }));
    expect(screen.getByRole('region', { name: 'Resume versions' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Back to editor' }));
    expect(resume).toHaveFocus();
    expect(resume).toHaveValue('Built SQL services');
    typeText('Resume text', 'Java');
    expect(job).toHaveValue('SQL and Java');
    expect(results).not.toBeInTheDocument();
    expect(mocks.invoke).not.toHaveBeenCalled();
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it('matches skills across labeled sections without treating benefits as qualifications', async () => {
    render(<ResumeGPT />);
    await screen.findByRole('option', { name: 'Backend' });
    runAnalysis('Java Spring Boot SQL', 'Required: Java, Spring Boot, SQL, Kafka. We offer competitive benefits. We are an equal opportunity employer.');
    const results = within(screen.getByRole('region', { name: 'Resume match results' }));
    expect(results.getByText('75%')).toBeInTheDocument();
    expect(results.getByText('spring boot')).toBeInTheDocument();
    expect(results.getByText('kafka')).toBeInTheDocument();
    expect(results.queryByText('benefits')).toBeNull();
    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it('previews local imports and invalidates a comparison only after changing the draft', async () => {
    render(<ResumeGPT />);
    await screen.findByRole('option', { name: 'Backend' });
    runAnalysis('Java', 'Java SQL');
    const upload = (text: string, name: string) => fireEvent.change(screen.getByLabelText('Import resume'),
      { target: { files: [new File([text], name)] } });
    upload('Rust', 'sample.md');
    fireEvent.click(await screen.findByText('Cancel import'));
    expect(screen.getByLabelText('Resume text')).toHaveValue('Java');
    upload('Java', 'sample.txt');
    fireEvent.click(await screen.findByText('Replace draft'));
    expect(screen.getByText('Match analysis')).toBeVisible();
    upload('SQL', 'sample.markdown');
    fireEvent.click(await screen.findByText('Replace draft'));
    expect(screen.queryByText('Match analysis')).toBeNull();
    expect(screen.getByLabelText('Resume text')).toHaveValue('SQL');
    expect(screen.getByLabelText('Job description')).toHaveValue('Java SQL');
    expect(mocks.upsert).not.toHaveBeenCalled();
    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it('validates input and supports local manual paste if profile lookup fails', async () => {
    mocks.profile.mockResolvedValue({ data: null, error: { message: 'offline' } });
    render(<ResumeGPT />);
    await screen.findByText(/Could not load your profile resume/);
    fireEvent.click(screen.getByRole('button', { name: 'Analyze match' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter both a resume and job description.');
    runAnalysis('Java Spark', 'Java Spark');
    const results = screen.getByRole('region', { name: 'Resume match results' });
    expect(within(results).getAllByText('100%')).toHaveLength(2);
  });

  it('only displays guidance anchored to the supplied resume and job', async () => {
    mocks.invoke.mockResolvedValue({ data: { suggestions: [
      { action: 'highlight', evidence: 'Built Spark pipelines', requirement: 'Spark', invented: 'AWS certifications' },
      { action: 'highlight', evidence: 'Managed Kubernetes cluster', requirement: 'Spark' },
      { action: 'clarify', evidence: 'Built Spark pipelines', requirement: 'Managed Kubernetes' },
      { action: 'invent', evidence: 'Built Spark pipelines', requirement: 'Spark' },
    ] }, error: null });
    render(<ResumeGPT />);
    runAnalysis();
    fireEvent.click(screen.getByRole('button', { name: 'Generate AI guidance' }));
    expect(document.querySelector('[data-owlffer="curious"]')).toBeInTheDocument();
    expect(await screen.findByText('Highlight this existing evidence when tailoring your resume.')).toBeInTheDocument();
    expect(document.querySelector('[data-owlffer="curious"]')).toBeNull();
    expect(screen.getByText('“Built Spark pipelines”')).toBeInTheDocument();
    expect(screen.queryByText(/Managed Kubernetes/)).not.toBeInTheDocument();
    expect(screen.queryByText(/AWS certifications/)).not.toBeInTheDocument();
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
    expect(mocks.invoke).toHaveBeenCalledWith('resume-tailor', {
      body: { resumeText: 'Built Spark pipelines with Java', jobDescription: 'Spark Java Python', consent: true },
    });
    expect(screen.getByLabelText('Resume text')).toHaveValue('Built Spark pipelines with Java');
  });

  it('keeps semantic comparison separate and requires explicit consent', async () => {
    mocks.invoke.mockResolvedValue({ data: { score: 0.84, model: 'text-embedding-3-small' }, error: null });
    render(<ResumeGPT />);
    runAnalysis();
    expect(mocks.invoke).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Send texts and compare meaning' }));
    expect(await screen.findByText('0.840')).toBeInTheDocument();
    expect(mocks.invoke).toHaveBeenCalledWith('resume-semantic', {
      body: { resumeText: 'Built Spark pipelines with Java', jobDescription: 'Spark Java Python', consent: true },
    });
    expect(screen.getByRole('region', { name: 'Resume match results' })).toBeInTheDocument();
    typeText('Job description', 'Different job');
    expect(screen.queryByText('0.840')).not.toBeInTheDocument();
  });

  it('accepts empty guidance and does not display malformed provider data', async () => {
    mocks.invoke
      .mockResolvedValueOnce({ data: { suggestions: [] }, error: null })
      .mockResolvedValueOnce({ data: { suggestions: 'invalid response' }, error: null });
    render(<ResumeGPT />);
    runAnalysis();
    fireEvent.click(screen.getByRole('button', { name: 'Generate AI guidance' }));
    expect(await screen.findByText('No verified source-based suggestions were returned.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Generate AI guidance' }));
    expect(document.querySelector('[data-owlffer="curious"]')).toBeInTheDocument();
    expect(await screen.findByText(/AI guidance is unavailable/)).toBeInTheDocument();
    expect(document.querySelector('[data-owlffer="curious"]')).toBeNull();
    expect(screen.queryByText('invalid response')).not.toBeInTheDocument();
  });

  it('keeps the deterministic result if the optional AI provider fails', async () => {
    mocks.invoke.mockResolvedValue({ data: null, error: { message: 'Provider unavailable' } });
    render(<ResumeGPT />);
    runAnalysis();
    fireEvent.click(screen.getByRole('button', { name: 'Generate AI guidance' }));
    expect(await screen.findByText(/AI guidance is unavailable/)).toBeInTheDocument();
    expect(screen.getByText('Match analysis')).toBeInTheDocument();
  });

  //= openspec/changes/connect-profile-resume/specs/profile-resume/spec.md#requirement-resume-workspace-connection
  //# The system SHALL link ResumeGPT to profile resume settings and allow an explicit save of the workspace draft as the canonical profile resume without modifying saved resume versions.
  it('links profile settings and explicitly promotes a draft without writing saved versions', async () => {
    mocks.profile.mockResolvedValue({ data: { resume_text: 'Base resume' }, error: null });
    render(<ResumeGPT />);
    expect(screen.getByRole('link', { name: 'Manage profile resume' })).toHaveAttribute('href', '/profile#resume-settings');
    await screen.findByDisplayValue('Base resume');
    typeText('Resume text', 'New source resume');
    expect(mocks.upsert).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save as profile resume' }));
    expect(await screen.findByText('Profile resume saved.')).toBeInTheDocument();
    expect(mocks.upsert).toHaveBeenCalledWith({ id: 'owner-a', resume_text: 'New source resume', resume_text_updated_at: expect.any(String) }, { onConflict: 'id', defaultToNull: false });
    expect(mocks.eq).toHaveBeenLastCalledWith('id', 'owner-a');
    expect(mocks.from.mock.calls.every(([table]) => table === 'profiles')).toBe(true);
  });

  it('does not replace manual input when a delayed profile read finishes', async () => {
    let resolveProfile!: (result: {data: {resume_text: string}; error: null}) => void;
    mocks.profile.mockReturnValue(new Promise(resolve => { resolveProfile = resolve; }));
    render(<ResumeGPT />);
    typeText('Resume text', 'My manual draft');
    await act(async () => {
      resolveProfile({ data: { resume_text: 'Saved profile' }, error: null });
    });
    expect(screen.getByLabelText('Resume text')).toHaveValue('My manual draft');
    fireEvent.click(screen.getByRole('button', {name: 'Use profile resume'}));
    expect(screen.getByLabelText('Resume text')).toHaveValue('Saved profile');
  });

  it('discards a pending tailoring result when the job description changes', async () => {
    let resolveGuidance!: (result: { data: { suggestions: unknown[] }; error: null }) => void;
    mocks.invoke.mockReturnValue(new Promise(resolve => { resolveGuidance = resolve; }));
    render(<ResumeGPT />);
    runAnalysis();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', {name: 'Generate AI guidance'}));
    });
    typeText('Job description', 'Different job');
    runAnalysis('Built Spark pipelines with Java', 'Different job');
    await act(async () => {
      resolveGuidance({ data: { suggestions: [{ action: 'highlight', evidence: 'Built Spark pipelines', requirement: 'Spark' }] }, error: null });
    });
    expect(screen.queryByText('Highlight this existing evidence when tailoring your resume.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', {name: 'Generate AI guidance'})).toBeEnabled();
  });

  it('clears version linkage and stale analysis after edits', async () => {
    render(<ResumeGPT />);
    await screen.findByRole('option', { name: 'Backend' });
    fireEvent.change(screen.getByLabelText('Load a saved resume'), { target: { value: 'version-a' } });
    typeText('Job description', 'Java Spark');
    fireEvent.click(screen.getByRole('button', { name: 'Analyze match' }));
    expect(screen.getByText('Saves this version with the current comparison scores.')).toBeInTheDocument();
    typeText('Job description', 'Scala');
    expect(screen.queryByText('Match analysis')).not.toBeInTheDocument();
    expect(screen.getByText('Saves this version without comparison scores.')).toBeInTheDocument();
    typeText('Resume text', 'A different resume');
    expect(screen.getByText('Select or save a resume version before linking it.')).toBeInTheDocument();
  });

  it('ranks multiple job descriptions in the same workspace', () => {
    render(<ResumeGPT />);
    typeText('Resume text', 'Java Spark');
    fireEvent.click(screen.getByText('Compare several jobs'));
    typeText('Job description 1', 'Cooking gardening');
    typeText('Job description 2', 'Java Spark');
    fireEvent.click(screen.getByRole('button', { name: 'Rank jobs' }));
    const ranking = screen.getByRole('list', { name: 'Job similarity ranking' });
    expect(within(ranking).getAllByRole('listitem').map(item => item.textContent)).toEqual([
      'Job 2: 100% text similarity',
      'Job 1: 0% text similarity',
    ]);
  });

  it('clears private draft data when the signed-in account changes', async () => {
    const { rerender } = render(<ResumeGPT />);
    runAnalysis('Private resume from owner A', 'Private job from owner A');
    mocks.user = { id: 'owner-b' };
    rerender(<ResumeGPT />);
    expect(screen.getByLabelText('Resume text')).toHaveValue('');
    expect(screen.getByLabelText('Job description')).toHaveValue('');
    expect(screen.queryByText('Match analysis')).not.toBeInTheDocument();
    expect(mocks.eq).toHaveBeenCalledWith('id', 'owner-b');
  });

  it('links ResumeGPT from the signed-in desktop and mobile navigation', async () => {
    render(<MemoryRouter initialEntries={['/resumegpt']}><Navbar isMenuOpen={true} setIsMenuOpen={vi.fn()} /></MemoryRouter>);
    const links = await screen.findAllByRole('link', { name: 'ResumeGPT' });
    expect(links).toHaveLength(2);
    for (const link of links) expect(link).toHaveAttribute('href', '/resumegpt');
  });
});
