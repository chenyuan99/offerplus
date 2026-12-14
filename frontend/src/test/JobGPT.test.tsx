import '@testing-library/jest-dom/vitest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  user: { id: 'owner-a' } as { id: string } | null,
  from: vi.fn(), select: vi.fn(), eq: vi.fn(), read: vi.fn(), invoke: vi.fn(),
}));

vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: mocks.user, loading: false }) }));
vi.mock('../lib/supabase', () => ({
  supabase: { from: mocks.from, functions: { invoke: mocks.invoke } },
}));

import { JobGPT } from '../pages/JobGPT';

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
