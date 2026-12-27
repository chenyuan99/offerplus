import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Navbar } from '../components/Navbar';
import { Dashboard } from '../pages/Dashboard';
import { Reapply } from '../pages/Reapply';
import { cooldownTag, findCooldown } from '../utils/cooldowns';

const { loadCooldowns, order, upsert } = vi.hoisted(() => ({
  loadCooldowns: vi.fn(), order: vi.fn(), upsert: vi.fn(),
}));
vi.mock('../services/cooldowns', () => ({ loadCooldowns }));
vi.mock('../lib/supabase', () => {
  const user = { id: 'synthetic-owner', email: 'owner@example.test' };
  return {
    supabase: {
      from: () => ({ select: () => ({ order, eq: () => ({ order }) }), upsert }),
      auth: {
        getUser: async () => ({ data: { user }, error: null }),
        getSession: async () => ({ data: { session: { user } } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }),
      },
    },
  };
});

const cooldown = {
  id: 1, company_name: 'Atlas', starts_on: '2020-01-01', eligible_on: null as string | null,
  reason: 'Recruiter notice', notes: null, cleared_at: null as string | null,
};
const application = (id: number, company_name: string, status = 'rejected') => ({
  id, company_name, status, job_title: 'Engineer', company_link: null, job_link: null, date_applied: '2026-01-01',
});

function openApp(path = '/dashboard') {
  render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/dashboard" element={<Dashboard />} />
    <Route path="/reapply" element={<Reapply />} />
  </Routes></MemoryRouter>);
}

beforeEach(() => {
  loadCooldowns.mockReset().mockResolvedValue([]);
  order.mockReset().mockResolvedValue({ data: [application(1, 'Atlas')] });
  upsert.mockReset().mockResolvedValue({ error: null });
});

//= openspec/changes/add-reapply-page/specs/reapply-page/spec.md#requirement-reapply-page
//# Signed-in users SHALL manage employer cooldowns on a Reapply page reached from the account menu and the dashboard.
describe('Reapply page', () => {
  it('opens from the dashboard with the form closed until requested', async () => {
    openApp();
    fireEvent.click(await screen.findByRole('link', { name: 'Reapply' }));
    expect(screen.getByRole('heading', { name: 'Reapply' })).toBeVisible();
    const add = await screen.findByRole('button', { name: 'Add cooldown' });
    expect(screen.queryByRole('form')).toBeNull();
    fireEvent.click(add);
    expect(screen.getByRole('form', { name: 'New cooldown' })).toBeVisible();
    expect(screen.getByLabelText('Employer')).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('form')).toBeNull();
  });

  it('is listed in the account menu and the phone menu', async () => {
    render(<MemoryRouter><Navbar isMenuOpen setIsMenuOpen={vi.fn()} /></MemoryRouter>);
    const phoneOnly = await screen.findAllByRole('link', { name: 'Reapply' });
    expect(phoneOnly).toHaveLength(1);
    expect(phoneOnly[0]).toHaveAttribute('href', '/reapply');
    const trigger = screen.getAllByRole('button').find(button => button.textContent?.includes('owner@example.test'));
    fireEvent.click(trigger!);
    expect(screen.getAllByRole('link', { name: 'Reapply' })).toHaveLength(2);
  });

  it('withholds the form after a failed load and recovers on retry', async () => {
    loadCooldowns.mockRejectedValueOnce(new Error('offline'));
    openApp('/reapply');
    expect(await screen.findByRole('alert')).toHaveTextContent('Cooldowns unavailable');
    expect(screen.queryByRole('button', { name: 'Add cooldown' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Add cooldown' })).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

//= openspec/changes/add-reapply-page/specs/reapply-page/spec.md#requirement-application-tags
//# The dashboard SHALL tag applications whose employer name matches a current cooldown and report when cooldowns could not be loaded.
describe('application tags', () => {
  it('shows a date only while the restriction is current', () => {
    const ending = { ...cooldown, eligible_on: '2027-03-15' };
    expect(cooldownTag(ending, '2027-03-14')).toBe('Reapply from Mar 15, 2027');
    expect(cooldownTag(ending, '2027-03-15')).toBeUndefined();
    expect(cooldownTag(cooldown, '2027-03-15')).toBe('Reapply date unknown');
    expect(cooldownTag({ ...cooldown, cleared_at: '2027-01-01' }, '2027-03-15')).toBeUndefined();
    expect(cooldownTag({ ...cooldown, starts_on: '2027-04-01' }, '2027-03-15')).toBe('Cooldown starts Apr 1, 2027');
  });

  it('ignores case and spacing but not similar names', () => {
    expect(findCooldown([cooldown], ' ATLAS ')).toBe(cooldown);
    expect(findCooldown([cooldown], 'Atlas Inc')).toBeUndefined();
  });

  it('tags every matching role and opens the record from the tag', async () => {
    loadCooldowns.mockResolvedValue([cooldown]);
    order.mockResolvedValue({ data: [application(1, 'atlas', 'applied'), application(2, 'Atlas'), application(3, 'Juniper', 'applied')] });
    openApp();
    const tags = await screen.findAllByRole('link', { name: /^Reapply date unknown/ });
    expect(tags).toHaveLength(2);
    expect(screen.queryByRole('link', { name: /^Set cooldown/ })).toBeNull();
    fireEvent.click(tags[0]);
    expect(await screen.findByRole('form', { name: 'Edit cooldown' })).toBeVisible();
    expect(screen.getByLabelText('Reason or source')).toHaveValue('Recruiter notice');
  });

  it('says when cooldowns are unavailable without hiding applications', async () => {
    loadCooldowns.mockRejectedValue(new Error('offline'));
    openApp();
    expect(await screen.findByText(/cooldowns are temporarily unavailable/)).toBeVisible();
    expect(screen.getByText('Atlas')).toBeVisible();
  });
});

//= openspec/changes/add-reapply-page/specs/reapply-page/spec.md#requirement-set-cooldown
//# A rejected application without a current cooldown SHALL link to the Reapply page with its employer filled in, opening an existing record for editing.
describe('set cooldown', () => {
  it('fills in the employer and saves only on submit', async () => {
    order.mockResolvedValue({ data: [application(1, 'Atlas'), application(2, 'Juniper', 'applied')] });
    openApp();
    const links = await screen.findAllByRole('link', { name: /^Set cooldown/ });
    expect(links).toHaveLength(1);
    fireEvent.click(links[0]);
    const form = await screen.findByRole('form', { name: 'New cooldown' });
    expect(within(form).getByLabelText('Employer')).toHaveValue('Atlas');
    expect(upsert).not.toHaveBeenCalled();
    fireEvent.change(within(form).getByLabelText('Reason or source'), { target: { value: 'Rejection email' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Add cooldown' }));
    await waitFor(() => expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ company_name: 'Atlas', reason: 'Rejection email', eligible_on: null }),
      { onConflict: 'user_id,company_key' },
    ));
    await waitFor(() => expect(screen.queryByRole('form')).toBeNull());
  });

  it('opens an expired record instead of replacing it', async () => {
    loadCooldowns.mockResolvedValue([{ ...cooldown, eligible_on: '2020-06-01', notes: 'Six months' }]);
    openApp();
    fireEvent.click(await screen.findByRole('link', { name: /^Set cooldown/ }));
    expect(await screen.findByRole('form', { name: 'Edit cooldown' })).toBeVisible();
    expect(screen.getByLabelText('Notes')).toHaveValue('Six months');
    expect(screen.getByLabelText(/Earliest eligible date/)).toHaveValue('2020-06-01');
  });
});
