import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DocumentManager } from '../components/DocumentManager';

const { sign, storage } = vi.hoisted(() => {
  const sign = vi.fn();
  return { sign, storage: vi.fn(() => ({ createSignedUrl: sign })) };
});

vi.mock('../lib/supabase', () => ({
  supabase: {
    storage: { from: storage },
    from: () => ({
      select: () => ({
        order: () => ({ data: [{
          id: '1', type: 'resume', name: 'Resume.pdf', file_path: 'owner/doc.pdf',
          file_url: 'https://example.test/legacy', file_size: 100, created_at: '2026-01-01',
        }] }),
      }),
    }),
  },
}));

afterEach(() => vi.unstubAllGlobals());

it('requests a temporary private download only on click and handles denied access', async () => {
  const assign = vi.fn();
  vi.stubGlobal('location', { assign });
  sign.mockResolvedValueOnce({ error: new Error('Access denied') })
    .mockResolvedValueOnce({ data: { signedUrl: 'https://example.test/signed' } });
  render(<DocumentManager />);
  const download = await screen.findByTitle('Download');
  expect(sign).not.toHaveBeenCalled();
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
  fireEvent.click(download);
  expect(await screen.findByText(/Access denied/)).toBeVisible();
  expect(assign).not.toHaveBeenCalled();
  fireEvent.click(download);
  await waitFor(() => expect(assign).toHaveBeenCalledWith('https://example.test/signed'));
  expect(storage).toHaveBeenCalledWith('documents');
  expect(sign).toHaveBeenCalledWith('owner/doc.pdf', 60, { download: 'Resume.pdf' });
});
