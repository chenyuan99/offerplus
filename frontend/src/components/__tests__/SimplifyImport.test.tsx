import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { SimplifyImport } from '../SimplifyImport';
const { save } = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock('../../services/simplifyImport', () => ({
  importSimplifyApplications: save,
  previewOwner: async () => 'user-1',
}));
const csv = 'Job Title,Company Name,Status,Date Applied\nEngineer,Acme,Applied,2026-11-24';
async function upload(text = csv) {
  fireEvent.click(screen.getByText('Import from Simplify'));
  const file = new File([text], 'simplify.csv', { type: 'text/csv' });
  Object.defineProperty(file, 'text', { value: async () => text });
  fireEvent.change(screen.getByLabelText(/Simplify CSV file/), {
    target: { files: [file] },
  });
  await screen.findByText(/Valid applications/);
}
beforeEach(() => {
  vi.resetAllMocks();
});
//= openspec/changes/import-from-simplify/specs/application-import/spec.md#requirement-confirm-import-from-dashboard
//# The dashboard SHALL support preview, cancellation, guarded confirmation, counts and refresh on success, and retry with visible errors on failure.
it('previews and cancels without writing', async () => {
  render(<SimplifyImport onImported={vi.fn()} />);
  await upload();
  expect(screen.getByText('Acme')).toBeInTheDocument();
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Cancel / close'));
  expect(screen.queryByText('Acme')).not.toBeInTheDocument();
});
it('blocks invalid rows', async () => {
  render(<SimplifyImport onImported={vi.fn()} />);
  await upload(csv.replace('Applied,2026', 'Unknown,2026'));
  expect(screen.getByRole('button', { name: 'Import applications' })).toBeDisabled();
  expect(save).not.toHaveBeenCalled();
});
it('reports success and refreshes only after a successful import', async () => {
  save.mockResolvedValue({ inserted: 1, skipped: 0 });
  const refresh = vi.fn();
  render(<SimplifyImport onImported={refresh} />);
  await upload();
  fireEvent.click(screen.getByText('Import applications'));
  await screen.findByText('1 imported, 0 skipped.');
  expect(save).toHaveBeenCalledWith(expect.any(Array), 'user-1');
  expect(refresh).toHaveBeenCalledOnce();
});
it('retains preview for retry after failure and blocks concurrent submissions', async () => {
  let reject!: (error: Error) => void;
  save.mockReturnValue(
    new Promise((_, fail) => {
      reject = fail;
    }),
  );
  const refresh = vi.fn();
  render(<SimplifyImport onImported={refresh} />);
  await upload();
  fireEvent.click(screen.getByText('Import applications'));
  expect(screen.getByText('Importing…')).toBeDisabled();
  expect(screen.getByText('Cancel / close')).toBeDisabled();
  reject(new Error('Database unavailable'));
  await screen.findByRole('alert');
  await waitFor(() => expect(screen.getByText('Import applications')).toBeEnabled());
  expect(screen.getByText('Acme')).toBeInTheDocument();
  expect(refresh).not.toHaveBeenCalled();
});
