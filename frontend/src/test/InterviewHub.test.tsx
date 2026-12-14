import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import InterviewHub from '../interview/InterviewHub';

vi.mock('../interview/catalog', () => ({
  companies: [{ name: 'Example Labs', slug: 'example-labs' }],
  topicLabels: { coding: 'Coding', sql: 'SQL', 'system-design': 'System design', behavioral: 'Behavioral' },
  problems: [
    { title: 'Sort events', slug: 'sort-events', topic: 'coding', difficulty: 'Easy', minutes: 12 },
    { title: 'Rank events', slug: 'rank-events', topic: 'sql', difficulty: 'Hard', minutes: 30 },
    { title: 'Query payments', slug: 'query-payments', topic: 'sql', difficulty: 'Easy', minutes: 10 },
    { title: 'Deliver events', slug: 'deliver-events', topic: 'system-design', difficulty: 'Hard', minutes: 45 },
    { title: 'Describe feedback', slug: 'describe-feedback', topic: 'behavioral', difficulty: 'Medium', minutes: 15 },
  ],
  searchProblems: (query: string, items: { title: string }[]) =>
    items.filter(item => item.title.toLowerCase().includes(query.toLowerCase())),
}));

function link(name: RegExp) {
  return screen.getByRole('link', { name });
}

//= openspec/changes/add-interview-hub/specs/interview-hub/spec.md#requirement-practice-discovery
//# Visitors SHALL be able to search and filter practice exercises without signing in.
it('combines local search, topic and level filters and clears an empty result', () => {
  render(<MemoryRouter><InterviewHub /></MemoryRouter>);
  expect(screen.getByRole('status')).toHaveTextContent('5 exercises');
  const search = screen.getByRole('searchbox', { name: 'Search exercises' });
  fireEvent.change(search, { target: { value: '  events  ' } });
  expect(screen.getByRole('status')).toHaveTextContent('3 exercises');
  fireEvent.click(screen.getByRole('button', { name: 'SQL' }));
  expect(screen.getByRole('status')).toHaveTextContent('1 exercise');
  expect(link(/Rank events/)).toHaveAttribute('href', '/interview/problems/rank-events');
  const level = screen.getByRole('combobox', { name: 'Difficulty' });
  fireEvent.change(level, { target: { value: 'Easy' } });
  expect(screen.getByText('No exercises match those filters.')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(search).toHaveValue('');
  expect(level).toHaveValue('');
  expect(screen.getByRole('button', { name: 'All topics' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('status')).toHaveTextContent('5 exercises');
});

it('provides direct links to preparation pages from the public library', () => {
  render(<MemoryRouter><InterviewHub /></MemoryRouter>);
  expect(link(/Example Labs/)).toHaveAttribute('href', '/interview/company/example-labs');
  expect(link(/Build a study plan/)).toHaveAttribute('href', '/interview/roadmap');
  expect(link(/^System design$/)).toHaveAttribute('href', '/interview/system-design');
  expect(link(/^Behavioral$/)).toHaveAttribute('href', '/interview/behavioral');
});

it('keeps the focused topic after resetting a search', () => {
  render(<MemoryRouter><InterviewHub topic="system-design" /></MemoryRouter>);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('System design');
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'feedback' } });
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(screen.getByRole('status')).toHaveTextContent('1 exercise');
  expect(link(/Deliver events/)).toHaveAttribute('href', '/interview/problems/deliver-events');
  expect(link(/All exercises/)).toHaveAttribute('href', '/interview');
});
