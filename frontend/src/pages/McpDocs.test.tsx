import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { Review } from '../components/LocalConnections.stories';
import { McpDocs } from './McpDocs';

const { subscribe, rpc, signOut } = vi.hoisted(() => ({
  subscribe: vi.fn(),
  rpc: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock('../lib/supabase', () => ({ supabase: { auth: { onAuthStateChange: subscribe, signOut }, rpc } }));
vi.mock('../components/SEO', () => ({ default: () => null }));

it('shows credential-free setup and discards selections and fingerprints when the account changes', async () => {
  const user = userEvent.setup();
  const unsubscribe = vi.fn();
  subscribe.mockReturnValue({ data: { subscription: { unsubscribe } } });
  rpc.mockResolvedValue({ data: [], error: null });
  const { unmount } = render(
    <MemoryRouter>
      <McpDocs />
    </MemoryRouter>,
  );
  expect(screen.getByLabelText('Checking account')).toBeVisible();
  const notify = subscribe.mock.calls[0][0];
  act(() => notify('INITIAL_SESSION', null));
  expect(screen.getByText('Sign in')).toHaveAttribute('href', '/login');
  const config = JSON.parse(screen.getByText(/--paired/).textContent!);
  expect(config.mcpServers.offersplus).toEqual({
    command: 'node',
    args: ['/absolute/path/offerplus/mcp/src/index.js', '--paired', 'https://test.supabase.co'],
  });
  act(() => notify('SIGNED_IN', { user: { id: 'first' } }));
  await screen.findByText(/No connections/);
  await user.type(screen.getByRole('textbox'), '1234');
  const boxes = screen.getAllByRole('checkbox');
  await user.click(boxes[0]);
  await user.click(boxes[1]);
  await user.click(boxes[0]);
  expect(boxes[0]).not.toBeChecked();
  expect(boxes[1]).toBeChecked();
  act(() => notify('SIGNED_IN', { user: { id: 'second' } }));
  await screen.findByText(/No connections/);
  expect(screen.getByText('second')).toBeVisible();
  expect(screen.getByRole('textbox')).toHaveValue('');
  for (const box of screen.getAllByRole('checkbox')) expect(box).not.toBeChecked();
  expect(rpc).toHaveBeenLastCalledWith('mcp_dashboard', { p_expected: 'second' });
  signOut.mockResolvedValue({ error: 'sensitive' });
  await user.click(screen.getByText('Switch account'));
  expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  expect(await screen.findByText(/Couldn’t verify/)).not.toHaveTextContent('sensitive');
  unmount();
  expect(unsubscribe).toHaveBeenCalledOnce();
});

it('recovers from a dashboard failure and distinguishes a denied proposal from approval', async () => {
  const user = userEvent.setup();
  subscribe.mockImplementation((notify) => {
    notify('INITIAL_SESSION', { user: { id: 'owner' } });
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
  const rows = await Review.args?.call?.('mcp_dashboard', {});
  rpc
    .mockResolvedValueOnce({ error: 'private' })
    .mockResolvedValueOnce({ data: rows })
    .mockResolvedValueOnce({ data: { state: 'denied' } })
    .mockResolvedValue({ data: [] });
  render(
    <MemoryRouter>
      <McpDocs />
    </MemoryRouter>,
  );
  expect(await screen.findByText(/Couldn’t verify/)).not.toHaveTextContent('private');
  await user.click(screen.getByText(/Refresh connections/));
  expect(await screen.findByText(/Test role · Synthetic/)).toBeVisible();
  await user.click(screen.getByText('Decline'));
  expect(await screen.findByText('No change was approved.')).toBeVisible();
  expect(rpc).toHaveBeenCalledWith('mcp_decide', expect.objectContaining({ p_allow: false, p_key: 'request' }));
});
