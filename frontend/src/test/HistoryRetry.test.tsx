import '@testing-library/jest-dom/vitest';
import { createHash } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Timeline } from '../career/History';
import { download } from '../career/ui';

vi.mock('../career/ui', async (actual) => ({
  ...(await actual<typeof import('../career/ui')>()),
  download: vi.fn(),
}));

const owner = 'owner';
const job = {
  applicationId: 7,
  savedJobId: null,
  company: 'Example',
  title: 'Role',
  description: 'Synthetic',
  draftId: null,
  confirmedId: null,
};
const version = { id: 'version', name: 'Saved', resume_text: 'Sample', created_at: '' };
const pdf = (body: string) => `%PDF-1.7\n${body} endobj\n%%EOF`;
const submit = () => fireEvent.click(screen.getByText(/Record past event/));
const method = () => screen.getByLabelText('Method');
const attach = (body: string, name = 'resume.pdf') =>
  fireEvent.change(screen.getByLabelText(/Final external file/), {
    target: { files: [new File([pdf(body)], name)] },
  });

type Entry = { id: string; action_id: string; document: string | null; checksum: string | null };

// Exercise the real form, Supabase query builder and download path. Drop the response only after storing the row.
async function open(loseWrites = true) {
  const rows = new Map<string, Entry>();
  const verify = vi.fn(async (entry: Entry) => Response.json(entry));
  const insert = vi.fn((entry: Entry) => {
    if (rows.has(entry.action_id)) return Response.json({ code: '23505' }, { status: 409 });
    const checksum = entry.document
      ? createHash('sha256')
          .update(Buffer.from(entry.document.slice(2), 'hex'))
          .digest('hex')
      : null;
    rows.set(entry.action_id, { ...entry, checksum, id: crypto.randomUUID() });
    if (loseWrites) throw new Error('Lost response');
    return new Response(null, { status: 201 });
  });
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
    const { pathname, searchParams } = new URL(url);
    if (!pathname.endsWith('/resume_events')) throw new Error('Unexpected table');
    if (options.method === 'POST') return insert(JSON.parse(String(options.body)));
    const eq = (key: string) => searchParams.get(key)?.slice(3);
    if (eq('user_id') !== owner) return new Response(null, { status: 403 });
    const all = [...rows.values()];
    if (eq('id')) return Response.json(all.find((row) => row.id === eq('id')));
    if (eq('application_id') !== '7') return new Response(null, { status: 403 });
    const action = eq('action_id');
    if (action) {
      const selected = searchParams.get('select')!.split(',');
      const entry = rows.get(action)!;
      const result = Object.fromEntries(Object.entries(entry).filter(([key]) => selected.includes(key)));
      return verify(result as Entry);
    }
    return Response.json(all);
  });
  render(<Timeline owner={owner} application={7} recording={{ owner, job, version, draft: '' }} />);
  await screen.findByLabelText('Method');
  fireEvent.change(method(), { target: { value: 'Portal' } });
  attach('first');
  return { rows, insert, verify };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function loseResponse() {
  submit();
  await screen.findByText(/Unable to record event/);
}

async function checkDownload(body: string) {
  fireEvent.click(await screen.findByText(/Download original/));
  await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
  expect(await vi.mocked(download).mock.calls[0][0].text()).toBe(pdf(body));
}

//= openspec/changes/connect-career-workflows/specs/career-workflows/spec.md#requirement-submission-history
//# Owners SHALL record separate dated recruiter and employer events with frozen context and optional private checksummed files.
it('waits for verification on a double click after a lost response, then downloads the one matching original', async () => {
  const { rows, verify, insert } = await open();
  await loseResponse();
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  verify.mockImplementationOnce(async (entry) => {
    await pending;
    return Response.json(entry);
  });
  submit();
  submit();
  await waitFor(() => expect(verify).toHaveBeenCalledTimes(1));
  expect(method()).toBeDisabled();
  expect(method()).toHaveValue('Portal');
  expect(screen.queryByText('History updated.')).toBeNull();
  release();
  await screen.findByText('History updated.');
  expect(method()).toHaveValue('');
  expect(insert).toHaveBeenCalledTimes(2);
  expect(rows.size).toBe(1);
  await checkDownload('first');
});

it.each(['resume.pdf', 'correct.pdf'])(
  'keeps the changed bytes of %s until a separate save is requested',
  async (name) => {
    const { rows, insert } = await open();
    await loseResponse();
    attach('corrected', name);
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('different file');
    expect(screen.getByText('Original · ' + name)).toBeVisible();
    expect(screen.queryByText('History updated.')).toBeNull();
    expect(rows.size).toBe(1);
    await checkDownload('first');
    expect(screen.queryByText('History updated.')).toBeNull();
    fireEvent.click(screen.getByText('Record as a separate event'));
    await screen.findByText(/Unable to record event/);
    submit();
    await screen.findByText('History updated.');
    expect(insert).toHaveBeenCalledTimes(4);
    expect([...rows.values()].map((row) => Buffer.from(row.document!.slice(2), 'hex').toString())).toEqual([
      pdf('first'),
      pdf('corrected'),
    ]);
  },
);

it.each([{ version_id: 'another' }, { description: 'A later job description' }, { resume_text: 'Another draft' }])(
  'does not acknowledge different frozen context (%o)',
  async (change) => {
    const { verify, rows } = await open();
    await loseResponse();
    verify.mockImplementationOnce(async (entry) => Response.json({ ...entry, ...change }));
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('different details');
    expect(method()).toHaveValue('Portal');
    expect(rows.size).toBe(1);
  },
);

it('preserves changed event details and lets the owner retry the original selections', async () => {
  const { rows } = await open();
  await loseResponse();
  fireEvent.change(method(), { target: { value: 'Email' } });
  submit();
  expect(await screen.findByRole('alert')).toHaveTextContent('different details');
  expect(method()).toHaveValue('Email');
  expect([...rows.values()]).toMatchObject([{ method: 'Portal' }]);
  fireEvent.change(method(), { target: { value: 'Portal' } });
  submit();
  await screen.findByText('History updated.');
  expect(rows.size).toBe(1);
  await checkDownload('first');
});

it('rejects invalid files without writing or discarding the form', async () => {
  const { insert } = await open();
  attach('first', 'wrong.txt');
  submit();
  await screen.findByText(/Choose a non-empty PDF/);
  fireEvent.change(screen.getByLabelText(/Final external file/), {
    target: { files: [new File(['not a PDF'], 'wrong.pdf')] },
  });
  submit();
  await screen.findByText(/Choose a valid PDF/);
  expect(insert).not.toHaveBeenCalled();
  expect(method()).toHaveValue('Portal');
});

it('distinguishes an omitted file from a stored original and verifies a text-only event', async () => {
  const { rows } = await open();
  fireEvent.click(screen.getByText('Remove attachment'));
  await loseResponse();
  attach('first');
  submit();
  await screen.findByRole('alert');
  fireEvent.click(screen.getByText('Remove attachment'));
  submit();
  await screen.findByText('History updated.');
  expect([...rows.values()]).toMatchObject([{ file_name: null, document: null, checksum: null }]);
});

it.each([
  { user_id: 'other' },
  { application_id: 8 },
  { action_id: 'other' },
  { id: null },
  { document: null },
  { document: '\\x616263' },
  { checksum: 'bad' },
])('fails closed when the saved event cannot be verified (%o)', async (change) => {
  const { rows, verify } = await open();
  await loseResponse();
  verify.mockImplementationOnce(async (entry) => Response.json({ ...entry, ...change }));
  submit();
  await screen.findByText(/Could not verify|integrity check failed/);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByText('History updated.')).toBeNull();
  expect(method()).toHaveValue('Portal');
  expect(screen.getByText(/Original · resume.pdf/)).toBeVisible();
  submit();
  await screen.findByText('History updated.');
  expect(rows.size).toBe(1);
});

it('verifies a fresh insert too and keeps the form after a denied read', async () => {
  const { verify, rows } = await open(false);
  verify.mockResolvedValueOnce(new Response(null, { status: 403 }));
  submit();
  await screen.findByText(/Could not verify/);
  expect(method()).toHaveValue('Portal');
  expect(screen.queryByText('History updated.')).toBeNull();
  submit();
  await screen.findByText('History updated.');
  expect(rows.size).toBe(1);
  await checkDownload('first');
});
