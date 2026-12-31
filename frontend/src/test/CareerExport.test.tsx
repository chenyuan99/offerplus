import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Export } from '../career/Export';

const make = vi.hoisted(() => vi.fn());
const download = vi.hoisted(() => vi.fn());
vi.mock('../career/documents', () => ({ renderDocuments: make }));
vi.mock('../career/ui', () => ({ button: '', card: '', input: '', download }));
vi.mock('../career/usage', () => ({ recordUsage: vi.fn() }));

const version = { name: 'Draft', id: '1', created_at: '2025-01-01', resume_text: 'First\n\nSecond' };
const output = { pages: [['First'], ['Second']], problems: [],
  pdf: new File(['pdf'], 'resume.pdf'), docx: new File(['docx'], 'resume.docx') };
afterEach(() => vi.resetAllMocks());

it('requires a fitting page target and re-verifies a changed order before download or attachment', async () => {
  const attach = vi.fn();
  make.mockResolvedValueOnce(output).mockResolvedValueOnce({ ...output, pages: [['Second', 'First']] });
  render(<Export version={version} owner="reader" attach={attach} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Page target exceeded');
  expect(screen.queryByText('Download resume.pdf')).toBeNull();
  fireEvent.change(screen.getByLabelText('Page target'), { target: { value: '2' } });
  fireEvent.click(screen.getByText('Download resume.pdf'));
  expect(download).toHaveBeenCalledWith(output.pdf, 'resume.pdf');
  fireEvent.click(screen.getByText('Section order'));
  fireEvent.click(screen.getAllByText('Move up')[1]);
  expect(screen.queryByText('Use resume.docx for history')).toBeNull();
  fireEvent.click(await screen.findByText('Use resume.docx for history'));
  expect(make).toHaveBeenLastCalledWith('Second\n\nFirst');
  expect(attach).toHaveBeenCalledWith(output.docx);
  expect(version.resume_text).toBe('First\n\nSecond');
});

it('withholds downloads when extracted text differs or rendering fails', async () => {
  make.mockResolvedValueOnce({ ...output, problems: ['DOCX mismatch'] })
    .mockRejectedValueOnce(new Error('unavailable font'));
  render(<Export version={version} owner="reader" />);
  await screen.findByText('DOCX mismatch');
  expect(screen.queryByText('Download resume.docx')).toBeNull();
  fireEvent.click(screen.getByText('Section order'));
  fireEvent.click(screen.getAllByText('Move up')[1]);
  expect(await screen.findByRole('alert')).toHaveTextContent('unavailable font');
  expect(screen.queryByText('Download resume.pdf')).toBeNull();
});
