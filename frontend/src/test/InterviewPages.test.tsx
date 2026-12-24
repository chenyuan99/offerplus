import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import InterviewPages from '../interview/InterviewPages';
import { problems } from '../interview/content';

const mock = vi.hoisted(() => ({ id: '', review: vi.fn() }));
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: mock.id ? { id: mock.id } : null, loading: false }) }));
vi.mock('../services/jobgptService', () => ({ generateJobGPT: mock.review }));

beforeEach(() => {
  mock.id = '';
  mock.review.mockReset().mockResolvedValue({ response: 'Try a boundary case.' });
});

function page(path = '/interview/problems/shipment-balance') {
  return <MemoryRouter initialEntries={[path]}><InterviewPages /></MemoryRouter>;
}

const answer = () => screen.getByRole('textbox', { name: 'Your answer' });
const consent = () => screen.getByRole('checkbox', { name: /I agree/ });
const submit = () => screen.getByRole('button', { name: 'Get AI feedback' });

//= openspec/changes/add-interview-hub/specs/interview-hub/spec.md#requirement-mock-interview
//# AI feedback SHALL require sign-in and explicit consent for the current answer.
it('requires fresh consent after edits and sends only the question and answer with instructions', async () => {
  mock.id = 'first';
  const view = render(page());
  expect(submit()).toBeDisabled();
  fireEvent.change(answer(), { target: { value: 'First idea' } });
  fireEvent.click(consent());
  fireEvent.change(answer(), { target: { value: 'Use a counter per code' } });
  expect(consent()).not.toBeChecked();
  expect(submit()).toBeDisabled();
  expect(mock.review).not.toHaveBeenCalled();
  fireEvent.click(consent());
  fireEvent.click(submit());
  expect(await screen.findByText('Try a boundary case.')).toBeVisible();
  expect(mock.review).toHaveBeenCalledWith({
    mode: 'general', consent: true, resumeText: '', companyName: '',
    input: expect.stringContaining(problems[0].prompt + '\nAnswer: Use a counter per code'),
  });
  expect(consent()).not.toBeChecked();
  mock.id = 'second';
  view.rerender(page());
  expect(answer()).toHaveValue('');
  expect(screen.queryByText('Try a boundary case.')).not.toBeInTheDocument();
});

it('supports guest practice, independent company guides and canonical navigation', () => {
  render(page('/interview/company/stripe'));
  expect(screen.getByText(/independent OfferPlus/)).toBeVisible();
  fireEvent.click(screen.getByRole('link', { name: /Reconcile two shipment scans/ }));
  expect(document.querySelector('link[rel="canonical"]')).toHaveAttribute('href', 'https://www.offerplus.io/interview/problems/shipment-balance');
  fireEvent.change(answer(), { target: { value: 'My draft' } });
  expect(screen.queryByText('Get AI feedback')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: 'All exercises' }));
  fireEvent.click(screen.getByRole('link', { name: /Reconcile two shipment scans/ }));
  expect(answer()).toHaveValue('');
  expect(mock.review).not.toHaveBeenCalled();
});

it('opens the independent PIMCO Java guide and its worked exercises as a guest', () => {
  render(page('/interview/company/pimco'));
  expect(screen.getByRole('heading', { name: 'PIMCO interview practice' })).toBeVisible();
  expect(screen.getByText(/Senior Java Developer/)).toBeVisible();
  expect(screen.getByText(/independent OfferPlus/)).toBeVisible();
  expect(screen.getAllByRole('listitem')).toHaveLength(6);
  fireEvent.click(screen.getByRole('link', { name: /Keep the latest exposure/ }));
  fireEvent.click(screen.getByText('Worked solution'));
  expect(screen.getByText(/ConcurrentHashMap/)).toBeVisible();
});

it('does not show provider diagnostics when feedback fails', async () => {
  mock.id = 'first';
  mock.review.mockRejectedValueOnce(new Error('provider diagnostics'));
  render(page());
  fireEvent.change(answer(), { target: { value: 'Try sorting' } });
  fireEvent.click(consent());
  fireEvent.click(submit());
  expect(await screen.findByText(/Feedback is unavailable/)).toBeVisible();
  expect(screen.queryByText(/provider diagnostics/)).not.toBeInTheDocument();
  expect(answer()).toHaveValue('Try sorting');
  expect(submit()).toBeDisabled();
});
