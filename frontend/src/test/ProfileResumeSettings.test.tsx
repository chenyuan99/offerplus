import '@testing-library/jest-dom/vitest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  from: vi.fn(), select: vi.fn(), eq: vi.fn(), read: vi.fn(), upsert: vi.fn(), single: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({ supabase: { from: mocks.from } }));

import { ProfileResumeSettings } from '../components/ProfileResumeSettings';
import { importProfileResume } from '../services/profileResume';

beforeEach(() => {
  vi.resetAllMocks();
  mocks.from.mockReturnValue({ select: mocks.select, upsert: mocks.upsert });
  mocks.select.mockReturnValue({ eq: mocks.eq });
  mocks.eq.mockReturnValue({ maybeSingle: mocks.read, select: () => ({ single: mocks.single }) });
  mocks.upsert.mockReturnValue({ select: () => ({ single: mocks.single }) });
  mocks.read.mockResolvedValue({ data: { resume_text: 'Saved source' }, error: null });
  mocks.single.mockResolvedValue({ data: { id: 'owner-a' }, error: null });
});

describe('Profile resume settings', () => {
  //= openspec/changes/connect-profile-resume/specs/profile-resume/spec.md#requirement-shared-profile-resume-editing
  //# The system SHALL allow an authenticated user to read and explicitly save their own canonical profile resume text from Profile settings.
  it('reads and saves only the owner profile', async () => {
    render(<ProfileResumeSettings userId="owner-a" />);
    const editor = await screen.findByDisplayValue('Saved source');
    expect(screen.getByRole('link', { name: 'Open ResumeGPT' })).toHaveAttribute('href', '/resumegpt');
    fireEvent.change(editor, { target: { value: 'Updated source' } });
    expect(mocks.upsert).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save profile resume' }));
    expect(await screen.findByText('Profile resume saved.')).toBeInTheDocument();
    expect(mocks.upsert).toHaveBeenCalledWith({ id: 'owner-a', resume_text: 'Updated source', resume_text_updated_at: expect.any(String) }, { onConflict: 'id', defaultToNull: false });
    expect(mocks.eq).toHaveBeenCalledWith('id', 'owner-a');
  });

  it('creates the missing owner profile on first explicit save without changing other fields', async () => {
    mocks.read.mockResolvedValue({ data: null, error: null });
    render(<ProfileResumeSettings userId="owner-a" />);
    const editor = screen.getByLabelText('Profile resume text');
    await vi.waitFor(() => expect(editor).toBeEnabled());
    expect(mocks.upsert).not.toHaveBeenCalled();
    fireEvent.change(editor, { target: { value: 'First resume' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save profile resume' }));
    expect(await screen.findByText('Profile resume saved.')).toBeInTheDocument();
    expect(mocks.upsert).toHaveBeenCalledWith(
      { id: 'owner-a', resume_text: 'First resume', resume_text_updated_at: expect.any(String) },
      { onConflict: 'id', defaultToNull: false },
    );
  });

  //= openspec/changes/connect-profile-resume/specs/profile-resume/spec.md#requirement-explicit-local-import
  //# The system SHALL allow plain text, Markdown and DOCX resume files to be imported locally into an editable profile draft without automatically saving or sending the file to an external service.
  it('imports Markdown for editing before any database write', async () => {
    render(<ProfileResumeSettings userId="owner-a" />);
    await screen.findByDisplayValue('Saved source');
    const file = new File(['# Experience\nRust and Java'], 'resume.md', { type: 'text/markdown' });
    fireEvent.change(screen.getByLabelText('Import text, Markdown or DOCX'), { target: { files: [file] } });
    await screen.findByText('Imported for review. Save to update your profile resume.');
    expect(screen.getByLabelText('Profile resume text')).toHaveValue('# Experience\nRust and Java');
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it('preserves draft on save failure and rejects unsupported or oversized files', async () => {
    mocks.single.mockResolvedValue({ error: { message: 'offline' } });
    render(<ProfileResumeSettings userId="owner-a" />);
    fireEvent.change(await screen.findByDisplayValue('Saved source'), { target: { value: 'My draft' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save profile resume' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Your draft is unchanged');
    expect(screen.getByDisplayValue('My draft')).toBeInTheDocument();
    await expect(importProfileResume(new File(['data'], 'resume.pdf'))).rejects.toThrow('DOCX');
    await expect(importProfileResume(new File(['a'.repeat(20_001)], 'resume.txt'))).rejects.toThrow('20,000');
  });
});
