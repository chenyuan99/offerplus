import '@testing-library/jest-dom/vitest';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ResumeSemantic } from '../components/ResumeSemantic';

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('../lib/supabase', () => ({ supabase: { functions: { invoke } } }));

const props = { resumeText: 'Synthetic TypeScript engineer', jobDescription: 'Example engineer', selectedVersionId: null };
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Send texts and compare meaning' }));

beforeEach(() => { invoke.mockReset(); });

describe('optional semantic analysis', () => {
  //= openspec/changes/integrate-resumegpt/specs/resume-analysis/spec.md#requirement-semantic-similarity
  //# The system SHALL support optional embedding-based similarity separately from lexical similarity and SHALL reject incompatible or invalid vectors.
  it('discloses provider sharing and sends text only on the explicitly labeled click', async () => {
    invoke.mockResolvedValue({ data: { score: -0.25, model: 'text-embedding-3-small' }, error: null });
    render(<ResumeSemantic {...props} />);
    expect(screen.getByText(/sends both texts to OpenAI/)).toBeInTheDocument();
    expect(invoke).not.toHaveBeenCalled();
    submit();
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('resume-semantic', {
      body: { resumeText: props.resumeText, jobDescription: props.jobDescription, consent: true },
    }));
    expect(await screen.findByText('-0.250')).toBeInTheDocument();
    expect(screen.getByText(/not a hiring probability/)).toBeInTheDocument();
  });

  it('hides stale results when the input changes', async () => {
    invoke.mockResolvedValue({ data: { score: 0.75, model: 'text-embedding-3-small' }, error: null });
    const { rerender } = render(<ResumeSemantic {...props} />);
    submit();
    expect(await screen.findByText('0.750')).toBeInTheDocument();
    rerender(<ResumeSemantic {...props} jobDescription="Different job" />);
    expect(screen.queryByText('0.750')).not.toBeInTheDocument();
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('rejects impossible scores and handles service errors without revealing raw payloads', async () => {
    invoke.mockResolvedValueOnce({ data: { score: 2, model: 'text-embedding-3-small' }, error: null });
    invoke.mockResolvedValueOnce({ data: null, error: { context: new Response('private text', { status: 429 }) } });
    render(<ResumeSemantic {...props} />);
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('semantic result was invalid');
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('busy');
    expect(screen.queryByText('private text')).not.toBeInTheDocument();
  });

  it('prevents blank or oversized input from being sent', () => {
    const { rerender } = render(<ResumeSemantic {...props} resumeText=" " />);
    expect(screen.getByRole('button')).toBeDisabled();
    rerender(<ResumeSemantic {...props} resumeText={'a'.repeat(20_001)} />);
    expect(screen.getByRole('button')).toBeDisabled();
    expect(invoke).not.toHaveBeenCalled();
  });
});
