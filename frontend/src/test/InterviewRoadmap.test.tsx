import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import InterviewRoadmap, { PracticeCompletion } from '../interview/InterviewRoadmap';
import { problems } from '../interview/catalog';
import { VerifiedDashboard } from './VerifiedDashboard';

vi.mock('../services/cooldowns', () => ({ loadCooldowns: async () => [] }));
vi.mock('../components/CompanyLogo', () => ({ CompanyLogo: () => null }));
vi.mock('../lib/supabase', () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: () => ({ data: [], eq() { return this; }, order: async () => ({ data: [
      { id: 42, user_id: 'owner', company_name: ' pimco ', job_title: 'Data Engineer', status: 'interview', date_applied: '2026-05-03' },
      { id: 43, user_id: 'owner', company_name: 'Example Labs', job_title: 'Backend Developer', status: 'oa', date_applied: '2026-05-02' },
      { id: 44, user_id: 'owner', company_name: 'Example Labs', job_title: 'Team Lead', status: 'vo', date_applied: '2026-05-01' },
      { id: 45, user_id: 'owner', company_name: 'Example Labs', job_title: 'Analyst', status: 'applied', date_applied: '2026-04-30' },
    ] }) }) }) }),
  },
}));

const values = new Map<string, string>();

beforeEach(() => {
  values.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
});

afterEach(() => vi.unstubAllGlobals());

function openPlan(url = '/interview/roadmap') {
  return render(<MemoryRouter initialEntries={[url]}><InterviewRoadmap /></MemoryRouter>);
}

//= openspec/changes/add-interview-hub/specs/interview-hub/spec.md#requirement-private-roadmap
//# Users SHALL be able to plan and track practice locally without publishing application details.
it('passes only a generic track from an active interview, assessment or onsite', async () => {
  render(<MemoryRouter><VerifiedDashboard /></MemoryRouter>);
  const buttons = await screen.findAllByRole('button', { name: /Details for/ });
  for (const [index, track] of ['data', 'systems', 'leadership'].entries()) {
    fireEvent.click(buttons[index]);
    expect(screen.getByRole('link', { name: 'Practice' })).toHaveAttribute('href', '/interview/roadmap?track=' + track);
    if (!index) expect(screen.getByRole('link', { name: 'PIMCO practice guide' })).toHaveAttribute('href', '/interview/company/pimco');
  }
  fireEvent.click(buttons[3]);
  expect(screen.queryByRole('link', { name: 'Practice' })).toBeNull();
  expect(values.size).toBe(0);
});

it('groups every exercise once, prioritizes the selected focus and retains completion across pages', () => {
  const plan = openPlan('/interview/roadmap?track=data');
  const sql = problems.find(p => p.topic === 'sql' && p.difficulty === 'Easy');
  if (!sql) throw new Error('Expected a beginner SQL exercise');
  expect(screen.getByLabelText('Role focus')).toHaveValue('data');
  expect(screen.getByRole('link', { name: /Next up/ })).toHaveAttribute('href', '/interview/problems/' + sql.slug);
  const checks = screen.getAllByRole('checkbox');
  expect(checks).toHaveLength(problems.length);
  expect(new Set(checks.map(check => check.getAttribute('aria-label'))).size).toBe(problems.length);
  const before = screen.getAllByRole('heading', { level: 2 }).length;
  fireEvent.change(screen.getByLabelText('Time per session'), { target: { value: '90' } });
  expect(screen.getAllByRole('heading', { level: 2 }).length).toBeLessThan(before);
  fireEvent.click(screen.getByLabelText('Completed ' + sql.title));
  expect(screen.getByRole('progressbar')).toHaveAttribute('value', '1');
  fireEvent.change(screen.getByLabelText('Role focus'), { target: { value: 'systems' } });
  expect([...values.values()].sort()).toEqual(['90', sql.slug, 'systems'].sort());
  plan.unmount();

  const detail = render(<PracticeCompletion problem={sql} />);
  expect(screen.getByRole('checkbox')).toBeChecked();
  fireEvent.click(screen.getByRole('checkbox'));
  detail.unmount();

  openPlan('/interview/roadmap?track=constructor');
  expect(screen.getByRole('progressbar')).toHaveAttribute('value', '0');
  expect(screen.getByLabelText('Role focus')).toHaveValue('systems');
  expect(screen.getByLabelText('Time per session')).toHaveValue('90');
});

it('keeps the plan usable and warns on blocked storage', () => {
  vi.stubGlobal('localStorage', undefined);
  openPlan();
  const first = screen.getAllByRole('checkbox')[0];
  fireEvent.click(first);
  expect(first).toBeChecked();
  expect(screen.getByRole('alert')).toHaveTextContent('could not be saved');
});
