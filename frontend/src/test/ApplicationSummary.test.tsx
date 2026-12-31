import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { opportunityHref } from '../utils/opportunityHref';
import { ApplicationSummary } from '../components/ApplicationSummary';
import { getStatusStyle, STATUS_STYLES } from '../lib/applicationStatus';
import type { ApplicationStatus } from '../types/supabase';

const application = {
  id: 42, job_title: 'Platform engineer', company_name: 'Atlas', company_link: '',
  date_applied: '2026-01-01',
};

const cooldown = {
  id: 1, company_name: ' ATLAS ', starts_on: '2020-01-01', eligible_on: null,
  reason: 'Employer policy', notes: null, cleared_at: null,
};
const saved = { resume_opportunities: { application_id: 42 } };

function show(status: ApplicationStatus, props: Partial<ComponentProps<typeof ApplicationSummary>> = {}) {
  const edit = vi.fn();
  const onToggle = vi.fn();
  const router = createMemoryRouter([{ path: '*', element: (
    <ApplicationSummary app={{ ...application, status, resume_confirmations: null }} tone={getStatusStyle(status).className}
      cooldowns={[]} expanded={false} restoring={null} detailsId="panel-42" onToggle={onToggle} edit={edit} {...props} />
  ) }]);
  render(<RouterProvider router={router} />);
  return { edit, onToggle, router, user: userEvent.setup() };
}

//= openspec/changes/align-application-dashboard/specs/align-application-dashboard/spec.md#requirement-compact-application-summaries
//# Each compact summary SHALL show company, role, plain status text with muted Rejected, applied date, submitted resume reference and independent Edit and disclosure controls.
it.each(Object.keys(STATUS_STYLES) as ApplicationStatus[])('renders plain %s without changing shared badges', status => {
  const style = getStatusStyle(status);
  show(status, { app: { ...application, status, resume_confirmations: { resume_versions: { name: 'Systems v2' } } } });
  expect(screen.getByText('Atlas')).toBeVisible();
  expect(screen.getByText('Platform engineer')).toBeVisible();
  expect(screen.getByText('Jan 1, 2026')).toBeVisible();
  expect(screen.getByText('Systems v2')).toBeVisible();
  const label = screen.getByText(style.label, { selector: 'span.font-medium' });
  if (status === 'rejected') expect(label).toHaveClass('text-gray-600');
  else expect(style.className.split(' ')).toContain(Array.from(label.classList).find(token => token.startsWith('text-')));
  expect(label.className).not.toMatch(/bg-|rounded/);
  expect(getStatusStyle('rejected').className).toBe('bg-red-100 text-red-800');
});

it('keeps disclosure focus and delegates Edit and Restore without toggling', async () => {
  const restore = vi.fn();
  const { edit, onToggle, user } = show('applied', { restore, expanded: true });
  const toggle = screen.getByRole('button', { name: /Details for Platform engineer at Atlas/ });
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  expect(toggle).toHaveAttribute('aria-controls', 'panel-42');
  expect(screen.queryByRole('link')).toBeNull();
  expect(within(toggle).queryByRole('button')).toBeNull();
  expect(within(toggle).queryByRole('link')).toBeNull();
  await user.tab();
  await user.keyboard('{Enter} ');
  expect(toggle).toHaveFocus();
  expect(onToggle).toHaveBeenCalledTimes(2);
  await user.click(screen.getByRole('button', { name: 'Restore Platform engineer at Atlas' }));
  await user.click(screen.getByRole('button', { name: 'Edit Platform engineer at Atlas' }));
  expect(restore).toHaveBeenCalledOnce();
  expect(edit).toHaveBeenCalledOnce();
  expect(onToggle).toHaveBeenCalledTimes(2);
});

it('keeps Edit available while restoring and marks a missing submission unconfirmed', () => {
  show('applied', { restoring: 42, restore: vi.fn() });
  expect(screen.getByText('Unconfirmed')).toBeVisible();
  expect(screen.getByText('Restoring…')).toBeDisabled();
  expect(screen.getByText('Edit')).toBeEnabled();
});

//= openspec/changes/align-application-dashboard/specs/align-application-dashboard/spec.md#requirement-application-next-step
//# Each summary SHALL show at most one next step for preparation, cooldown or review and none for offers or accepted offers.
it.each([
  ['interview', 'Prepare for interview'], ['oa', 'Prepare for OA'], ['vo', 'Prepare for VO'],
] as const)('prioritizes %s preparation even without a confirmation', (status, label) => {
  show(status, { cooldowns: [cooldown], app: { ...application, status, ...saved } });
  expect(screen.getByRole('link')).toHaveAccessibleName(label);
  expect(screen.getByRole('link')).toHaveAttribute('href', '/jobgpt?applicationId=42&prepare=1');
});

it.each(['offer', 'accepted'] as const)('omits every next step for %s', status => {
  show(status, { cooldowns: [cooldown], app: { ...application, status, ...saved } });
  expect(screen.queryByRole('link')).toBeNull();
  expect(screen.getByText('Edit')).toBeEnabled();
});

it.each([
  ['applied', [cooldown], 'Reapply date unknown'],
  ['in_progress', [{ ...cooldown, starts_on: '2099-01-03' }], 'Cooldown starts Jan 3, 2099'],
  ['rejected', [{ ...cooldown, eligible_on: '2099-03-01' }], 'Reapply from Mar 1, 2099'],
  ['rejected', [{ ...cooldown, eligible_on: '2021-03-01' }], 'Set cooldown'],
  ['rejected', [], 'Set cooldown'],
] as const)('opens only the employer cooldown for %s with %j', async (status, records, label) => {
  const { user, router, onToggle } = show(status, { cooldowns: [...records], app: { ...application, status, ...saved } });
  const link = screen.getByRole('link');
  expect(link).toHaveTextContent(label);
  await user.click(link);
  expect(router.state.location).toMatchObject({ pathname: '/reapply', state: { employer: 'Atlas' } });
  expect(onToggle).not.toHaveBeenCalled();
});

it('does not use a placeholder employer for a cooldown', () => {
  show('rejected', { app: { ...application, status: 'rejected', company_name: '' } });
  expect(screen.getByText('Company')).toBeVisible();
  expect(screen.queryByRole('link')).toBeNull();
});

it.each([
  ['applied', { application_id: 42 }, 'Review match'],
  ['in_progress', undefined, 'Review job description'],
  ['applied', { application_id: 19 }, 'Review job description'],
] as const)('opens the %s application for review', (status, resume_opportunities, label) => {
  show(status, { app: { ...application, status, resume_opportunities } });
  expect(screen.getByRole('link')).toHaveAccessibleName(label);
  expect(screen.getByRole('link')).toHaveAttribute('href', '/resumegpt?applicationId=42');
});

it('distinguishes a missing version from a draft and never infers a file from a name', () => {
  const app = {
    ...application, status: 'applied' as const,
    application_resume_versions: { resume_versions: { name: 'New draft' } },
    resume_confirmations: { resume_versions: null },
  };
  show('applied', { app });
  expect(screen.getByText('Unavailable')).toBeVisible();
  expect(screen.queryByText('New draft')).toBeNull();
  expect(screen.queryByText(/download|original file/i)).toBeNull();
});

it('shows the version label alone even when it looks like a filename', () => {
  const app = {
    ...application, status: 'applied' as const,
    resume_confirmations: { resume_versions: { name: 'Systems.pdf' } },
  };
  show('applied', { app });
  expect(screen.getByText('Systems.pdf').closest('a,button')).toBeNull();
  expect(screen.queryByText(/download|original file/i)).toBeNull();
  expect(screen.getByRole('button', { name: /Details for/ })).toHaveAttribute('aria-expanded', 'false');
});

it('keeps the employer link separate from the native disclosure', () => {
  show('applied', { app: { ...application, status: 'applied', company_link: 'https://example.test/' } });
  const company = screen.getByRole('link', { name: 'Atlas' });
  expect(company).toHaveAttribute('href', 'https://example.test/');
  expect(company.closest('button')).toBeNull();
  expect(screen.getByText('Checking…')).toBeVisible();
});

it('builds tool links using only encoded identifiers and no requests', () => {
  const fetch = vi.spyOn(globalThis, 'fetch');
  try {
    expect(opportunityHref('resumegpt', { applicationId: 42 })).toBe('/resumegpt?applicationId=42');
    expect(opportunityHref('jobgpt', { savedJobId: 'a&b' }, 'c+d')).toBe('/jobgpt?savedJobId=a%26b&versionId=c%2Bd');
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    fetch.mockRestore();
  }
});
