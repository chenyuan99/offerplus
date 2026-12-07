import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { H1BExportButton } from '../components/h1b/H1BExportButton';
import { H1BUrlExamples } from '../components/h1b/H1BUrlExamples';

describe('H1B keyboard controls', () => {
  it('opens and dismisses export options using the keyboard', async () => {
    const user = userEvent.setup();
    const record = { case_number: 'test', case_status: 'CERTIFIED', job_title: 'Engineer', employer_name: 'Example' };
    render(<H1BExportButton data={[record]} totalRecords={2} onExportAll={vi.fn()} />);

    const toggle = screen.getByRole('button', { name: 'Export CSV' });
    toggle.focus();
    await user.keyboard('{Enter}');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    const dismiss = screen.getByRole('button', { name: 'Close export options' });
    dismiss.focus();
    await user.keyboard('{Enter}');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(dismiss).not.toBeInTheDocument();
  });

  it('exposes example navigation and copying as separate keyboard controls', async () => {
    const user = userEvent.setup();
    render(<H1BUrlExamples />);
    await user.click(screen.getByRole('button', { name: 'Show Examples' }));

    const link = screen.getByRole('link', { name: /Google Software Engineers/ });
    const copy = screen.getByRole('button', { name: 'Copy URL for Google Software Engineers' });
    expect(link).toHaveAttribute('href', expect.stringContaining('/h1b?employer=Google'));
    expect(link).not.toContainElement(copy);
    link.focus();
    await user.tab();
    expect(copy).toHaveFocus();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    try {
      await user.keyboard('{Enter}');
      expect(writeText).toHaveBeenCalledWith(link.getAttribute('href'));
    } finally {
      writeText.mockRestore();
    }
  });
});
