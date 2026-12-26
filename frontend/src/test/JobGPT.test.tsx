import '@testing-library/jest-dom/vitest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  user: { id: 'owner-a' } as { id: string } | null,
  from: vi.fn(), select: vi.fn(), eq: vi.fn(), read: vi.fn(), invoke: vi.fn(),
}));

vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: mocks.user, loading: false }) }));
vi.mock('../components/auth/LinkedInSignIn', () => ({ LinkedInSignIn: () => null }));
vi.mock('../lib/supabase', () => ({
  supabase: { from: mocks.from, functions: { invoke: mocks.invoke } },
}));

import { MemoryRouter } from 'react-router-dom';
import { JobGPT } from '../pages/JobGPT';
import Login from '../pages/auth/Login';

const consent = () => screen.getByRole('checkbox', { name: /I agree to send/ });
const generate = () => screen.getByRole('button', { name: 'Generate' });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.user = { id: 'owner-a' };
  mocks.from.mockReturnValue({ select: mocks.select });
  mocks.select.mockReturnValue({ eq: mocks.eq });
  mocks.eq.mockReturnValue({ maybeSingle: mocks.read });
  mocks.read.mockResolvedValue({ data: { resume_text: 'Built Rust data pipelines' }, error: null });
  mocks.invoke.mockResolvedValue({ data: { response: 'Grounded response', model: 'gpt-4o-mini', mode: 'why_company' }, error: null });
});

//= openspec/changes/integrate-owlffer-web/specs/website-mascot/spec.md#requirement-ai-feedback
//# JobGPT and ResumeGPT SHALL show the curious owl during generation and ResumeGPT SHALL show discovery alongside local match results.
describe('JobGPT shared context', () => {
  //= openspec/changes/integrate-jobgpt-profile/specs/jobgpt-integration/spec.md#requirement-shared-resume-context
  //# The system SHALL load only the authenticated user's canonical profile resume for JobGPT and include it in an AI request only when the user explicitly selects it.
  it('loads the owner profile and includes it only on explicit selection and consent', async () => {
    render(<JobGPT />);
    const include = await screen.findByRole('checkbox', { name: /Include my saved profile resume/ });
    expect(mocks.eq).toHaveBeenCalledWith('id', 'owner-a');
    expect(screen.getByRole('link', { name: 'Manage profile resume' })).toHaveAttribute('href', '/profile#resume-settings');
    expect(include).not.toBeChecked();
    expect(mocks.invoke).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Company Name'), { target: { value: 'Example' } });
    fireEvent.click(include);
    expect(generate()).toBeDisabled();
    fireEvent.click(consent());
    fireEvent.click(generate());
    expect(document.querySelector('[data-owlffer="curious"]')).toBeInTheDocument();
    expect(await screen.findByText('Grounded response')).toBeInTheDocument();
    expect(document.querySelector('[data-owlffer="curious"]')).toBeNull();
    expect(mocks.invoke).toHaveBeenCalledWith('jobgpt-prompt', { body: {
      mode: 'why_company', input: '', companyName: 'Example', resumeText: 'Built Rust data pipelines',
      consent: true, model: 'gpt-4o-mini',
    } });
    expect(consent()).not.toBeChecked();
  });

  //= openspec/changes/integrate-jobgpt-profile/specs/jobgpt-integration/spec.md#requirement-authenticated-server-side-ai
  //# The system SHALL generate JobGPT responses through an authenticated Edge Function using server-only provider credentials and explicit consent, with bounded inputs and sanitized errors.
  it('generates without a saved resume and retains the entered prompt on provider failure', async () => {
    mocks.read.mockResolvedValue({ data: null, error: null });
    mocks.invoke.mockResolvedValue({ data: null, error: { context: { status: 429 }, message: 'provider details' } });
    render(<JobGPT />);
    await screen.findByText(/No saved profile resume/);
    fireEvent.click(screen.getByRole('button', { name: /General Custom prompts/ }));
    fireEvent.change(screen.getByLabelText('Your Prompt'), { target: { value: 'Career advice' } });
    fireEvent.click(consent());
    fireEvent.click(generate());
    expect(document.querySelector('[data-owlffer="curious"]')).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent('JobGPT is busy');
    expect(document.querySelector('[data-owlffer="curious"]')).toBeNull();
    expect(screen.getByLabelText('Your Prompt')).toHaveValue('Career advice');
    expect(mocks.invoke).toHaveBeenCalledWith('jobgpt-prompt', { body: {
      mode: 'general', input: 'Career advice', companyName: undefined, resumeText: undefined,
      consent: true, model: 'gpt-4o-mini',
    } });
  });

  it('does not include an available resume unless selected and resets state for another account', async () => {
    const view = render(<JobGPT />);
    await screen.findByRole('checkbox', { name: /Include my saved profile resume/ });
    fireEvent.change(screen.getByLabelText('Company Name'), { target: { value: 'Example' } });
    fireEvent.change(screen.getByLabelText('Your Background & Experience'), { target: { value: 'Manual background' } });
    fireEvent.click(consent());
    fireEvent.click(generate());
    await screen.findByText('Grounded response');
    expect(mocks.invoke).toHaveBeenCalledWith('jobgpt-prompt', { body: {
      mode: 'why_company', input: 'Manual background', companyName: 'Example', resumeText: undefined,
      consent: true, model: 'gpt-4o-mini',
    } });
    mocks.user = { id: 'owner-b' };
    mocks.read.mockResolvedValue({ data: null, error: null });
    view.rerender(<JobGPT />);
    await screen.findByText(/No saved profile resume/);
    expect(screen.getByLabelText('Company Name')).toHaveValue('');
    expect(screen.queryByText('Grounded response')).not.toBeInTheDocument();
    expect(mocks.eq).toHaveBeenLastCalledWith('id', 'owner-b');
  });

  it('does not load or generate when signed out', () => {
    mocks.user = null;
    render(<JobGPT />);
    expect(screen.getByText('Sign in to use JobGPT.')).toBeInTheDocument();
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.invoke).not.toHaveBeenCalled();
  });
});

describe('JobGPT workspace', () => {
  const mode = (name: RegExp) => screen.getByRole('button', { name });
  const prompt = (value: string) => fireEvent.change(screen.getByLabelText('Your Prompt'), { target: { value } });

  async function generateGeneral() {
    mocks.invoke.mockResolvedValue({ data: {
      response: 'Grounded response', model: 'gpt-4o-mini', mode: 'general', systemPrompt: 'System text',
    }, error: null });
    render(<JobGPT />);
    fireEvent.click(mode(/General Custom/));
    prompt('Career advice');
    fireEvent.click(consent());
    fireEvent.click(generate());
    await screen.findByText('Grounded response');
  }

  //= openspec/changes/improve-jobgpt-workspace/specs/jobgpt-workspace/spec.md#requirement-retained-mode-drafts
  //# JobGPT SHALL keep each mode's prompt and answer in memory while the workspace is open and require new consent after a mode change.
  //= openspec/changes/improve-jobgpt-workspace/specs/jobgpt-workspace/spec.md#requirement-selected-mode-semantics
  //# JobGPT SHALL expose the selected mode to assistive technology.
  it('keeps the prompt and answer for each mode and exposes the selection', async () => {
    await generateGeneral();
    fireEvent.click(consent());
    fireEvent.click(mode(/Behavioral Interview/));
    expect(mode(/Behavioral Interview/)).toHaveAttribute('aria-pressed', 'true');
    expect(mode(/General Custom/)).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByLabelText('Question')).toHaveValue('');
    expect(screen.queryByText('Grounded response')).not.toBeInTheDocument();
    expect(consent()).not.toBeChecked();
    fireEvent.click(mode(/General Custom/));
    expect(screen.getByLabelText('Your Prompt')).toHaveValue('Career advice');
    expect(screen.getByText('Grounded response')).toBeInTheDocument();
  });

  it('keeps the previous answer when generating again fails', async () => {
    await generateGeneral();
    mocks.invoke.mockResolvedValue({ data: null, error: { context: { status: 504 } } });
    fireEvent.click(consent());
    fireEvent.click(screen.getByRole('button', { name: 'Generate again' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('timed out');
    expect(screen.getByText('Grounded response')).toBeInTheDocument();
  });

  //= openspec/changes/improve-jobgpt-workspace/specs/jobgpt-workspace/spec.md#requirement-task-first-layout
  //# JobGPT SHALL present writing tasks before resume options and offer task shortcuts with or without a selected job.
  it('offers tasks before the resume without replacing a written prompt', async () => {
    render(<JobGPT />);
    await screen.findByRole('checkbox', { name: /Include my saved profile resume/ });
    const task = screen.getByRole('button', { name: 'Cover letter' });
    const resume = screen.getByRole('region', { name: 'Shared profile resume' });
    expect(task.compareDocumentPosition(resume) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(task);
    expect(screen.getByLabelText<HTMLTextAreaElement>('Your Prompt').value).toMatch(/^Cover letter for \[role\] at \[company\]/);
    fireEvent.click(screen.getByRole('button', { name: 'Recruiter reply' }));
    expect(screen.getByLabelText<HTMLTextAreaElement>('Your Prompt').value).not.toContain('Cover letter');
    prompt('My own words');
    fireEvent.click(task);
    expect(screen.getByLabelText<HTMLTextAreaElement>('Your Prompt').value).toMatch(/^Cover letter[^]*My own words$/);
  });

  //= openspec/changes/improve-jobgpt-workspace/specs/jobgpt-workspace/spec.md#requirement-compact-layout
  //# JobGPT SHALL use the app container without a second frame and keep modes and resume status compact on phones.
  it('adds no second frame and keeps modes in one row', () => {
    const { container } = render(<JobGPT />);
    expect(container.firstElementChild).not.toHaveClass('min-h-screen');
    expect(container.firstElementChild).not.toHaveClass('bg-gray-50');
    expect(screen.getByRole('group', { name: 'Mode' })).toHaveClass('grid-cols-3');
  });

  //= openspec/changes/improve-jobgpt-workspace/specs/jobgpt-workspace/spec.md#requirement-generation-guidance
  //# JobGPT SHALL explain beside the generate button which confirmation is missing without relaxing consent.
  it('explains the missing confirmation until consent is given', () => {
    render(<JobGPT />);
    expect(generate()).toBeDisabled();
    expect(generate()).toHaveAccessibleDescription(/Tick the box above/);
    fireEvent.click(consent());
    expect(generate()).toBeEnabled();
    expect(screen.queryByText(/Tick the box above/)).not.toBeInTheDocument();
  });

  //= openspec/changes/improve-jobgpt-workspace/specs/jobgpt-workspace/spec.md#requirement-answer-first-results
  //# JobGPT SHALL show the generated answer with a copy action before collapsed generation details.
  it('copies the answer, reports a clipboard failure and collapses details', async () => {
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('denied'));
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    try {
      await generateGeneral();
      const answer = within(screen.getByRole('region', { name: 'Generated Response' }));
      fireEvent.click(answer.getByRole('button', { name: 'Copy' }));
      expect(await answer.findByText('Copied to clipboard')).toBeInTheDocument();
      expect(writeText).toHaveBeenCalledWith('Grounded response');
      fireEvent.click(answer.getByRole('button', { name: 'Copy' }));
      expect(await answer.findByText(/copy it manually/)).toBeInTheDocument();
      const details = answer.getByText('Generation details').closest('details');
      expect(details).not.toHaveAttribute('open');
      expect(details).toHaveTextContent('System text');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  //= openspec/changes/improve-jobgpt-workspace/specs/jobgpt-workspace/spec.md#requirement-sign-in-context
  //# Login SHALL describe JobGPT when it is the requested destination, using fixed text.
  it.each([
    ['/login?redirectTo=%2Fjobgpt', 'Sign in to use JobGPT'],
    ['/login?redirectTo=%2Fjobgpt%3FapplicationId%3D42', 'Sign in to use JobGPT'],
    ['/login?redirectTo=%2Fjobgpt-other', 'Sign in to your account'],
    ['/login', 'Sign in to your account'],
  ])('describes the destination at %s', (url, heading) => {
    render(<MemoryRouter initialEntries={[url]}><Login /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument();
  });
});
