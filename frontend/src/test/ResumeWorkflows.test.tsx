import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ResumeImport } from '../components/ResumeImport';
import { importDocxInWorker } from '../services/resumeDocx';

vi.mock('../services/resumeDocx', () => ({ importDocxInWorker: vi.fn() }));
vi.mock('../lib/supabase', () => ({ supabase: {} }));

function upload(file: File) {
  fireEvent.change(screen.getByLabelText('Import resume'), { target: { files: [file] } });
}

//= openspec/changes/improve-resume-workflows/specs/resume-workflows/spec.md#requirement-local-import
//# ResumeGPT SHALL preview a local document and replace the draft only after approval.
it('rejects empty, oversized and malformed files and ignores a stale local read', async () => {
  const replace = vi.fn();
  render(<ResumeImport onReplace={replace} />);
  upload(new File(['  '], 'empty.txt'));
  await screen.findByText(/contains no resume/);
  upload(new File(['a'.repeat(20001)], 'large.txt'));
  await screen.findByText(/20,000/);
  vi.mocked(importDocxInWorker).mockRejectedValueOnce(new Error('Invalid DOCX'));
  upload(new File(['bad'], 'bad.docx'));
  await screen.findByText(/Invalid DOCX/);
  let finish!: (text: string) => void;
  const late = new File(['text'], 'slow.txt');
  vi.spyOn(late, 'text').mockReturnValue(new Promise(resolve => { finish = resolve; }));
  upload(late);
  vi.mocked(importDocxInWorker).mockResolvedValueOnce('Reviewed text');
  upload(new File(['fixture'], 'resume.docx'));
  await screen.findByText('Reviewed text');
  await act(async () => { finish('Stale import'); });
  expect(screen.queryByText('Stale import')).toBeNull();
  expect(replace).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Replace draft'));
  expect(replace).toHaveBeenCalledWith('Reviewed text');
});
