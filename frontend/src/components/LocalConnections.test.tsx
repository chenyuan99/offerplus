import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { LocalConnections } from './LocalConnections';

vi.mock('../lib/supabase', () => ({ supabase: {} }));
const account = { id: 'owner', email: 'test@example.invalid' };
const fingerprint = 'a'.repeat(64);

//= openspec/changes/connect-local-mcp/specs/local-mcp-connection/spec.md#requirement-local-consent
//# The website SHALL show the app and signed-in account, offer switch and deny, and default to reads with independent write choices.
describe('local MCP consent', () => {
  it('names the app and account, starts read only, and allows keyboard denial', async () => {
    const user = userEvent.setup();
    const call = vi.fn(async (name: string) => (name === 'mcp_pair' ? null : []));
    render(<LocalConnections account={account} setup call={call} />);
    await screen.findByText(/No connections/);
    expect(screen.getByText(/Connect OfferPlus local MCP/)).toBeVisible();
    expect(screen.getByText(account.email)).toBeVisible();
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
    screen.getAllByRole('checkbox').forEach((box) => expect(box).not.toBeChecked());
    await user.tab();
    expect(screen.getByRole('button', { name: 'Switch account' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('textbox')).toHaveFocus();
    await user.keyboard(fingerprint);
    for (let i = 0; i < 4; i++) await user.tab();
    expect(screen.getByRole('button', { name: 'Deny' })).toHaveFocus();
    await user.keyboard('{Enter}');
    await screen.findByText(/Denied/);
    expect(call).toHaveBeenCalledWith('mcp_pair', {
      p_expected: 'owner',
      p_scopes: [],
      p_allow: false,
      p_challenge: fingerprint,
    });
  });

  it('submits only the named permission and binds the visible account', async () => {
    const user = userEvent.setup();
    const call = vi.fn(async (name: string) => (name === 'mcp_pair' ? 'public-id' : []));
    render(<LocalConnections account={account} setup call={call} />);
    await user.click(screen.getByText(/Allow selected/));
    expect(screen.getByRole('alert')).toHaveTextContent(/64 characters/);
    await user.type(screen.getByRole('textbox'), fingerprint);
    await user.click(screen.getByRole('checkbox', { name: /submitted.*text only/i }));
    await user.click(screen.getByText(/Allow selected/));
    await screen.findByText(/public-id/);
    expect(call).toHaveBeenCalledWith('mcp_pair', {
      p_expected: 'owner',
      p_scopes: ['receipts'],
      p_allow: true,
      p_challenge: fingerprint,
    });
  });

  it('shows the exact job, version and request before a single decision', async () => {
    const user = userEvent.setup();
    const target = { company: 'Synthetic', title: 'Test job', resume_text: 'Exact text' };
    const rows = [
      {
        id: 'client',
        activated: true,
        scopes: ['receipts'],
        requests: [
          {
            id: 'receipt',
            operation: 'record_resume_submission',
            target,
            payload: { application_id: 1, version_id: 'snapshot' },
          },
        ],
      },
    ];
    const call = vi.fn(async (name: string) => (name === 'mcp_dashboard' ? rows : { state: 'approved' }));
    render(<LocalConnections account={account} call={call} />);
    await screen.findByText(/Test job · Synthetic/);
    expect(screen.getByText('Exact text')).toBeVisible();
    expect(screen.getByText('snapshot')).toBeVisible();
    expect(call).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: /Replace the draft/ }));
    expect(call).toHaveBeenCalledWith('mcp_decide', {
      p_connection: 'client',
      p_key: 'receipt',
      p_target: target,
      p_allow: true,
    });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/Approved.*text only/i));
    await user.click(screen.getByText('Disconnect'));
    expect(call).toHaveBeenCalledWith('mcp_disconnect', { p_id: 'client' });
  });

  it('hides raw failures', async () => {
    render(
      <LocalConnections
        account={account}
        call={async () => {
          throw Error('private');
        }}
      />,
    );
    expect(await screen.findByRole('alert')).not.toHaveTextContent('private');
  });
});
