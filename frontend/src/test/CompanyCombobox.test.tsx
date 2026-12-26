import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EditApplication } from '../pages/EditApplication';
import { ApplicationForm } from '../components/ApplicationForm';

const { create } = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock('../services/api', () => ({ applicationsService: { create } }));

const request = vi.fn<typeof fetch>();
const companies = (...names: string[]) => Response.json(names.map(name => ({ name })));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('fetch', request);
});

afterEach(() => vi.unstubAllGlobals());

function renderForm() {
  render(<MemoryRouter><ApplicationForm onSuccess={vi.fn()} /></MemoryRouter>);
  return screen.getByRole('combobox', { name: /Company Name/ });
}

//= openspec/changes/lazy-load-application-companies/specs/application-company-suggestions/spec.md#requirement-lazy-loading
//# Add Application SHALL load suggestions only when the company field opens, page through matches on demand and ignore stale searches.
it('fetches on focus and appends a page only near the end of the list', async () => {
  const names = Array.from({ length: 21 }, (_, i) => 'Company ' + (10 + i));
  request.mockResolvedValueOnce(companies(...names)).mockResolvedValueOnce(companies('Company 30'));
  const input = renderForm();
  expect(input).toBeRequired();
  expect(request).not.toHaveBeenCalled();
  expect(input).toHaveAttribute('aria-expanded', 'false');
  fireEvent.focus(input);
  expect(screen.getByRole('status')).toHaveTextContent('Loading companies');
  const list = screen.getByRole('listbox');
  expect(await within(list).findAllByRole('option')).toHaveLength(20);
  expect(request).toHaveBeenCalledOnce();
  expect(String(request.mock.calls[0][0])).toContain('/rpc/application_company_suggestions');
  Object.defineProperties(list, { scrollHeight: { value: 800 }, clientHeight: { value: 200 } });
  fireEvent.scroll(list, { target: { scrollTop: 100 } });
  expect(list).toHaveAttribute('aria-busy', 'false');
  fireEvent.scroll(list, { target: { scrollTop: 590 } });
  fireEvent.scroll(list);
  await screen.findByRole('option', { name: 'Company 30' });
  expect(within(list).getAllByRole('option')).toHaveLength(21);
  expect(JSON.parse(String(request.mock.calls[1][1]?.body))).toEqual({
    search_term: '', after_name: 'Company 29',
  });
  fireEvent.scroll(list);
  expect(list).toHaveAttribute('aria-busy', 'false');
  expect(request).toHaveBeenCalledTimes(2);
});

it('debounces typing, ignores late results and accepts a pointer selection', async () => {
  let finish!: (response: Response) => void;
  request.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce(companies('Acme'));
  const user = userEvent.setup();
  const input = renderForm();
  await user.click(input);
  await waitFor(() => expect(request).toHaveBeenCalledOnce());
  await user.keyboard('acm');
  const option = await screen.findByRole('option', { name: 'Acme' });
  expect(request).toHaveBeenCalledTimes(2);
  expect(JSON.parse(String(request.mock.calls[1][1]?.body))).toEqual({
    search_term: 'acm', after_name: null,
  });
  await act(async () => finish(companies('Old result')));
  expect(screen.queryByText('Old result')).toBeNull();
  await user.click(option);
  expect(input).toHaveValue('Acme');
  expect(screen.queryByRole('listbox')).toBeNull();
  expect(create).not.toHaveBeenCalled();
});

//= openspec/changes/lazy-load-application-companies/specs/application-company-suggestions/spec.md#requirement-company-entry
//# Users SHALL be able to select a company by pointer or keyboard or submit a typed name even when suggestions fail.
it('selects by keyboard without submitting and saves the chosen name', async () => {
  request.mockResolvedValueOnce(companies('Acme', 'Beacon'));
  const user = userEvent.setup();
  const input = renderForm();
  await user.click(input);
  const option = await screen.findByRole('option', { name: 'Beacon' });
  await user.keyboard('{ArrowDown}{ArrowDown}');
  expect(input).toHaveAttribute('aria-activedescendant', option.id);
  await user.keyboard('{Enter}');
  expect(input).toHaveValue('Beacon');
  expect(input).toHaveAttribute('aria-expanded', 'false');
  expect(create).not.toHaveBeenCalled();
  await user.type(screen.getByLabelText(/Job Title/), 'Engineer');
  await user.click(screen.getByText('Create Application'));
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ company_name: 'Beacon' }));
});

it.each([
  [200, 'No matches'],
  [403, 'Suggestions unavailable'],
] as const)('preserves manual entry after a lookup returns %i', async (status, message) => {
  request.mockImplementation(async () => Response.json(status === 200 ? [] : { message: 'Denied' }, { status }));
  const input = renderForm();
  fireEvent.change(input, { target: { value: 'New Company' } });
  await screen.findByText(new RegExp(message));
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(screen.queryByRole('listbox')).toBeNull();
  fireEvent.change(screen.getByLabelText(/Job Title/), { target: { value: 'Designer' } });
  fireEvent.click(screen.getByText('Create Application'));
  await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({ company_name: 'New Company' })));
});

async function renderEditor() {
  request.mockResolvedValueOnce(Response.json({
    job_title: 'Designer', company_name: 'Acme', status: 'applied',
    company_link: 'https://acme.example', date_applied: '2026-10-01',
  }));
  render(
    <MemoryRouter initialEntries={['/edit/42']}>
      <Routes>
        <Route path="/edit/:id" element={<EditApplication />} />
        <Route path="/dashboard" element={<h1>Dashboard</h1>} />
      </Routes>
    </MemoryRouter>
  );
  return screen.findByRole('combobox', { name: /Company Name/ });
}

async function saveEditor(company: string) {
  request.mockResolvedValueOnce(Response.json({ status: 'applied' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
  await screen.findByText('Dashboard');
  const write = request.mock.calls.find(([, options]) => options?.method === 'PATCH');
  expect(String(write?.[0])).toContain('id=eq.42');
  expect(JSON.parse(String(write?.[1]?.body))).toMatchObject({
    company_name: company, job_title: 'Designer', company_link: 'https://acme.example',
  });
}

//= openspec/changes/lazy-load-application-companies/specs/application-company-suggestions/spec.md#requirement-editing-a-company
//# Edit Application SHALL show the saved company, load suggestions only on interaction and allow saving a selected, typed or blank name.
it('searches the saved company on focus and saves a new selection only after confirmation', async () => {
  const input = await renderEditor();
  expect(input).toHaveValue('Acme');
  expect(request).toHaveBeenCalledOnce();
  request.mockResolvedValueOnce(companies('Acme Labs'));
  const user = userEvent.setup();
  await user.click(input);
  await screen.findByRole('option', { name: 'Acme Labs' });
  expect(JSON.parse(String(request.mock.calls[1][1]?.body))).toEqual({
    search_term: 'Acme', after_name: null,
  });
  await user.keyboard('{Escape}');
  expect(input).toHaveValue('Acme');
  expect(screen.queryByRole('listbox')).toBeNull();
  request.mockResolvedValueOnce(companies('Acme Labs'));
  await user.click(input);
  await user.click(await screen.findByRole('option', { name: 'Acme Labs' }));
  expect(input).toHaveValue('Acme Labs');
  expect(request).toHaveBeenCalledTimes(3);
  await saveEditor('Acme Labs');
});

it.each(['New employer', ''])('allows manual company edits including clearing the name (%s)', async name => {
  const input = await renderEditor();
  expect(input).not.toBeRequired();
  fireEvent.change(input, { target: { value: name } });
  fireEvent.blur(input);
  await saveEditor(name);
});
