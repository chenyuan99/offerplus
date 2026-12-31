import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { Navbar } from '../components/Navbar';
import { CompanyDetail } from '../pages/CompanyDetail';
import { VerifiedDashboard } from './VerifiedDashboard';

vi.mock('../services/cooldowns', () => ({ loadCooldowns: async () => [] }));
vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { user: { email: 'example@example.invalid' } } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          data: [],
          eq() { return this; },
          order: async () => ({ data: [{
            id: 42, user_id: 'owner', company_name: 'Example Labs', job_title: 'Engineer',
            status: 'applied', date_applied: '2026-01-01', notes: 'Private note',
          }] }),
        }),
      }),
    }),
  },
}));

function Destination() {
  const { state } = useLocation();
  return <output>{JSON.stringify(state)}</output>;
}

//= openspec/changes/add-referral-manager/specs/referral-manager/spec.md#requirement-entry-points
//# Company and application actions SHALL open the referral manager with employer context.
it.each([
  ['/company/Example%20Labs', 'Request Referral', { employer: 'Example Labs' }],
  ['/dashboard', 'Referral for Engineer at Example Labs', { employer: 'Example Labs', applicationId: 42 }],
] as const)('opens only the relevant referral context from %s', async (path, name, context) => {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/company/:companyName" element={<CompanyDetail />} />
        <Route path="/dashboard" element={<VerifiedDashboard />} />
        <Route path="/referrals" element={<Destination />} />
      </Routes>
    </MemoryRouter>
  );
  if (path === '/dashboard') fireEvent.click(await screen.findByRole('button', { name: /Details for/ }));
  const link = await screen.findByRole('link', { name });
  expect(link).toHaveAttribute('href', '/referrals');
  fireEvent.click(link);
  expect(JSON.parse(screen.getByRole('status').textContent ?? 'null')).toEqual(context);
});

it('includes Referrals in the signed-in desktop navigation', async () => {
  render(
    <MemoryRouter initialEntries={['/referrals']}>
      <Navbar isMenuOpen={false} setIsMenuOpen={vi.fn()} />
    </MemoryRouter>
  );
  const link = await screen.findByRole('link', { name: 'Referrals' });
  expect(link).toHaveAttribute('aria-current', 'page');
  expect(link).toHaveAttribute('href', '/referrals');
});

it('closes the mobile menu when a signed-in user selects Referrals', async () => {
  const setOpen = vi.fn();
  render(
    <MemoryRouter initialEntries={['/referrals']}>
      <Navbar isMenuOpen setIsMenuOpen={setOpen} />
    </MemoryRouter>
  );
  const dialog = screen.getByRole('dialog');
  const mobile = await within(dialog).findByRole('link', { name: 'Referrals' });
  expect(mobile).toHaveAttribute('aria-current', 'page');
  fireEvent.click(mobile);
  expect(setOpen).toHaveBeenCalledWith(false);
});
