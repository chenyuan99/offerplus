import { StrictMode, type ComponentType } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { OwlfferLoadingBoundary } from '../components/OwlfferLoader';
import { H1BViewerNative } from '../components/h1b/H1BViewerNative';
import { Companies } from '../pages/Companies';
import { CompanyDetail } from '../pages/CompanyDetail';
import { Internship } from '../pages/Internship';
import { JobPostings } from '../pages/JobPostings';
import { H1BNativeFilterService as filings } from '../services/h1bNativeFilterService';

const load = vi.hoisted(() => vi.fn());
vi.mock('../lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ order: load, eq: load, neq: () => ({ returns: load }) }) }) },
}));
vi.mock('axios', () => ({ default: { get: load } }));
vi.mock('../components/SEO', () => ({ default: () => null }));
vi.mock('../components/CompanyLogo', () => ({ CompanyLogo: () => null }));

const pose = () => document.querySelector('[data-owlffer="searching"]');
const emptyFilings = {
  data: [], totalRecords: 0, currentPage: 1, totalPages: 0, pageSize: 50,
  hasNextPage: false, hasPreviousPage: false,
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(filings, 'getUniqueEmployers').mockResolvedValue([]);
  vi.spyOn(filings, 'getUniqueStatuses').mockResolvedValue([]);
  vi.spyOn(filings, 'getUniqueJobTitles').mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  load.mockReset();
});

async function advance(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
}

function slow<T>(value: T) {
  return new Promise<T>(resolve => setTimeout(() => resolve(value), 300));
}

function show(Page: ComponentType) {
  render(
    <MemoryRouter initialEntries={['/company/Example']}>
      <OwlfferLoadingBoundary>
        <Routes><Route path="/company/:companyName" element={<Page />} /></Routes>
      </OwlfferLoadingBoundary>
    </MemoryRouter>
  );
}

//= openspec/changes/animate-search-loading/specs/search-loading/spec.md#requirement-pending-searches
//# Job postings, companies, company details, internships and H-1B filings SHALL label pending requests immediately and delay the searching pose for at least 250 milliseconds.
it.each([
  { Page: Companies, label: 'companies', result: /No companies found/ },
  { Page: JobPostings, label: 'job postings', result: /No job postings available/ },
  { Page: CompanyDetail, label: 'company details', result: /Visit Website/ },
  { Page: Internship, label: 'internships', result: /No items found/ },
  { Page: H1BViewerNative, label: 'filings', result: /No applications found/ },
])('labels slow $label requests and removes the status on completion', async ({ Page, label, result }) => {
  load.mockImplementation(() => slow({ data: Page === Internship ? { results: [], count: 0 } : [] }));
  vi.spyOn(filings, 'getFilteredApplications').mockImplementation(() => slow(emptyFilings));
  show(Page);
  const status = screen.getByText(`Loading ${label}…`);
  expect(status).toBeVisible();
  await advance(249);
  expect(pose()).toBeNull();
  await advance(1);
  expect(pose()).toHaveClass('owl-motion');
  expect(screen.queryByText(result)).toBeNull();
  await advance(50);
  expect(status).not.toBeInTheDocument();
  expect(screen.getByText(result)).toBeVisible();
  //= openspec/changes/animate-search-loading/specs/search-loading/spec.md#requirement-search-completion
  //# Company, job and filing searches SHALL show the empty message without replaying the searching animation immediately after a visible loader.
  if (Page === Companies || Page === JobPostings || Page === H1BViewerNative) {
    expect(pose()).not.toHaveClass('owl-motion');
  } else {
    expect(pose()).toBeNull();
  }
});

it('does not reveal a late loader after a fast response', async () => {
  load.mockResolvedValue({ data: [{ id: 'fixture', company_name: 'Example', title: 'Analyst' }] });
  show(JobPostings);
  await advance(0);
  expect(screen.getByText('Analyst')).toBeVisible();
  await advance(500);
  expect(pose()).toBeNull();
});

it('never starts the loader for a missing company route parameter', () => {
  render(<MemoryRouter><CompanyDetail /></MemoryRouter>);
  expect(screen.getByText('Company not found')).toBeVisible();
  expect(screen.queryByRole('status')).toBeNull();
});

it('skips an abandoned filing request during a strict mode remount', async () => {
  const fetch = vi.spyOn(filings, 'getFilteredApplications').mockResolvedValue(emptyFilings);
  render(<StrictMode><MemoryRouter><H1BViewerNative /></MemoryRouter></StrictMode>);
  await advance(0);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(screen.getByText('No applications found')).toBeVisible();
});

it('keeps filing search usable and starts the delay after the final filter debounce', async () => {
  const fetch = vi.spyOn(filings, 'getFilteredApplications').mockResolvedValueOnce(emptyFilings)
    .mockImplementation(() => new Promise((_, reject) => setTimeout(() => reject(new Error('Offline')), 300)));
  show(H1BViewerNative);
  await advance(0);
  const query = screen.getByLabelText('Search Applications');
  fireEvent.change(query, { target: { value: 'En' } });
  await advance(280);
  fireEvent.change(query, { target: { value: 'Engineer' } });
  await advance(299);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(pose()).toBeNull();
  await advance(1);
  expect(fetch).toHaveBeenCalledTimes(2);
  await advance(249);
  expect(pose()).toBeNull();
  await advance(1);
  expect(pose()).toBeInTheDocument();
  expect(query).toBeEnabled();
  await advance(50);
  expect(screen.getByRole('button', { name: 'Retry' })).toBeVisible();
  expect(query).toHaveValue('Engineer');
  expect(pose()).toBeNull();
  expect(screen.queryByText('Loading filings…')).toBeNull();
});
