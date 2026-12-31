import { act, renderHook } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { createH1BFilterUrl, parseH1BFiltersFromUrl, useUrlFilters } from '../hooks/useUrlFilters';

const example = {
  employer: 'A & B', status: 'CERTIFIED', jobTitle: 'C++ Engineer',
  searchTerm: 'R&D #1', minSalary: 0, maxSalary: 140000,
};
const base = 'https://example.test/filings';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('round-trips reserved characters and zero salary without empty query strings', () => {
  expect(parseH1BFiltersFromUrl(createH1BFilterUrl(example, base))).toEqual(example);
  expect(createH1BFilterUrl({ minSalary: null })).toBe(window.location.origin + '/h1b');
  expect(createH1BFilterUrl({}, base)).toBe(base);
});

it('accepts old links, prefers canonical keys and ignores invalid bounds', () => {
  expect(parseH1BFiltersFromUrl(base + '?job_title=Dev&q=AI&min_salary=12&max_salary=34'))
    .toEqual({ jobTitle: 'Dev', searchTerm: 'AI', minSalary: 12, maxSalary: 34 });
  expect(parseH1BFiltersFromUrl(base + '?search=QA&q=AI&minSalary=low&maxSalary=high'))
    .toEqual({ searchTerm: 'QA' });
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(parseH1BFiltersFromUrl('invalid')).toEqual({});
  expect(error).toHaveBeenCalledOnce();
});

it('debounces URL edits, follows history and cancels pending writes on clear', () => {
  vi.useFakeTimers();
  const { result } = renderHook(() => ({
    ...useUrlFilters({ debounceMs: 100 }),
    search: useLocation().search,
    navigate: useNavigate(),
  }), {
    wrapper: ({ children }) => <MemoryRouter initialEntries={['/h1b?q=old&job_title=QA&min_salary=1&max_salary=2']}>
      {children}
    </MemoryRouter>,
  });
  expect(result.current.filters).toMatchObject({ searchTerm: 'old', jobTitle: 'QA', minSalary: 1, maxSalary: 2 });
  act(() => result.current.updateFilters({ searchTerm: 'draft' }));
  act(() => vi.advanceTimersByTime(50));
  act(() => result.current.updateFilters(example));
  expect(parseH1BFiltersFromUrl(result.current.getShareableUrl())).toEqual(example);
  act(() => vi.advanceTimersByTime(99));
  expect(result.current.search).toContain('q=old');
  act(() => vi.advanceTimersByTime(1));
  expect(result.current.search).toBe(new URL(createH1BFilterUrl(example)).search);
  act(() => { void result.current.navigate('/h1b?employer=Atlas&minSalary=bad'); });
  expect(result.current.filters).toMatchObject({ employer: 'Atlas', minSalary: null, searchTerm: '' });
  act(() => result.current.setFiltersFromUrl({ status: 'DENIED' }));
  expect(result.current.filters).toMatchObject({ employer: '', status: 'DENIED' });
  act(() => result.current.clearFilters());
  act(() => vi.advanceTimersByTime(100));
  expect(result.current.search).toBe('');
  expect(result.current.getShareableUrl()).toBe(window.location.origin + window.location.pathname);
});
