import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import Referrals from '../pages/Referrals';

const account = vi.hoisted(() => ({ owner: 'account-a', transport: vi.fn() }));
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: { id: account.owner }, loading: false }) }));
vi.mock('../lib/supabase', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  return { supabase: createClient('https://storage.example.invalid', 'synthetic', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: account.transport },
  }) };
});

const role = { id: 42, company_name: 'Example Labs', job_title: 'Engineer' };
const contact = { id: 'synthetic-id', employer: 'Example Labs', channel: 'email', contact_value: 'test@example.invalid', notes: null };
const draft = { id: 'draft-id', contact_id: contact.id, application_id: 42, stage: 'draft', follow_up_on: null };
const view = <MemoryRouter initialEntries={[{ pathname: '/referrals', state: { employer: role.company_name, applicationId: 42 } }]}>
  <Referrals />
</MemoryRouter>;

beforeEach(() => {
  account.owner = 'account-a';
  account.transport.mockReset().mockImplementation(async (url: string, options: RequestInit) => {
    const path = new URL(url).pathname;
    if (options.method === 'GET') return Response.json(path.endsWith('/applications')
      ? [role, { ...role, id: 21, company_name: 'Other', job_title: 'Analyst' }] : []);
    if (options.method === 'DELETE') return Response.json({ id: contact.id });
    if (path.endsWith('/referral_contacts')) return Response.json(contact);
    return Response.json({ ...draft, ...JSON.parse(String(options.body)) });
  });
});

//= openspec/changes/add-referral-manager/specs/referral-manager/spec.md#requirement-private-workspace
//# The workspace SHALL allow signed-in users to add, find and remove private contacts and create draft requests for matching applications.
it('links a draft from application context, updates the stage and confirms deletion using owner filters', async () => {
  render(view);
  fireEvent.click(await screen.findByText('Add contact'));
  expect(screen.getByLabelText('Employer')).toHaveValue(role.company_name);
  fireEvent.change(screen.getByLabelText('Contact detail'), { target: { value: contact.contact_value } });
  fireEvent.click(screen.getByText('Save contact'));
  expect(await screen.findByLabelText('Link application')).toHaveValue('42');
  expect(screen.queryByText(/Analyst/)).toBeNull();
  fireEvent.change(screen.getByLabelText('Search contacts'), { target: { value: 'unmatched' } });
  expect(screen.queryByText('Create draft')).toBeNull();
  fireEvent.change(screen.getByLabelText('Search contacts'), { target: { value: 'labs' } });
  fireEvent.click(screen.getByText('Create draft'));
  fireEvent.change(await screen.findByLabelText('Stage'), { target: { value: 'requested' } });
  fireEvent.click(screen.getByText('Save changes'));
  await screen.findByText('Request updated.');
  fireEvent.click(screen.getByText('Contacts (1)'));
  fireEvent.click(screen.getByText('Delete'));
  expect(account.transport.mock.calls.some(([, opts]) => opts.method === 'DELETE')).toBe(false);
  fireEvent.click(screen.getByText('Confirm deletion'));
  await screen.findByText('Requests (0)');
  expect(screen.getByText('Contacts (0)')).toBeTruthy();
  const posts = [];
  for (const [url, opts] of account.transport.mock.calls) {
    const target = new URL(url);
    expect(target.origin).toBe('https://storage.example.invalid');
    expect(decodeURIComponent(target.href)).not.toContain(contact.contact_value);
    if (opts.method === 'POST') posts.push(JSON.parse(opts.body));
    else expect(target.searchParams.get('user_id')).toBe('eq.account-a');
  }
  expect(posts).toEqual([
    { employer: role.company_name, channel: 'email', contact_value: contact.contact_value, notes: null, user_id: 'account-a' },
    { application_id: role.id, contact_id: contact.id, user_id: 'account-a', stage: 'draft' },
  ]);
});

it('drops unsaved contact details and the previous employer on account switch', async () => {
  const Page = () => <MemoryRouter><Referrals /></MemoryRouter>;
  const page = render(<Page />);
  fireEvent.click(await screen.findByText('Add contact'));
  fireEvent.change(screen.getByLabelText('Contact detail'), { target: { value: contact.contact_value } });
  account.owner = 'account-b';
  page.rerender(<Page />);
  expect(screen.queryByDisplayValue(contact.contact_value)).toBeNull();
  await screen.findByText('Add contact');
  expect(account.transport.mock.calls.slice(-3).every(([url]) =>
    new URL(url).searchParams.get('user_id') === 'eq.account-b')).toBe(true);
});

it('redacts errors and can reload without showing a partial directory', async () => {
  account.transport.mockResolvedValueOnce(Response.json({ message: 'synthetic diagnostic' }, { status: 403 }));
  render(view);
  await screen.findByRole('alert');
  expect(screen.queryByText(/synthetic diagnostic/)).toBeNull();
  fireEvent.click(screen.getByText('Try again'));
  await waitFor(() => expect(screen.getByText('Add contact')).toBeTruthy());
});
