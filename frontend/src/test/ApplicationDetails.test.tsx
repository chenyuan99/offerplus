import { createHash } from 'node:crypto';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { VerifiedOwner } from '../components/auth/verifiedOwner';
import { Dashboard } from '../pages/Dashboard';

vi.mock('../services/cooldowns', () => ({ loadCooldowns: async () => [] }));
const auth = vi.hoisted(() => ({ owner: 'A' }));
vi.mock('../lib/supabase', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  const client = createClient('https://example.invalid', 'synthetic', { auth: { persistSession: false } });
  return { supabase: {
    from: client.from.bind(client),
    auth: { getSession: async () => ({ data: { session: { user: { id: auth.owner } } } }) },
  } };
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type RequestKind = 'list' | 'choice' | 'references' | 'text' | 'draft' | 'activity' | 'submitted file' | 'activity file';
interface RequestInfo {
  kind: RequestKind;
  owner: string;
  id: number;
  columns: string;
}
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const toggle = (id = 1) => fireEvent.click(button('Details for Engineer at Studio ' + id));
const bytes = (name: string) => Buffer.from('%PDF-1.4 synthetic ' + name + ' endobj %%EOF');
const denied = () => Response.json({ message: 'private failure' }, { status: 403 });

function event(owner: string, id: number, kind: 'submitted' | 'activity') {
  const filename = owner + id + '-' + kind + '.pdf';
  return {
    id: kind + id, user_id: owner, application_id: id, kind: 'employer', version_id: 'sent-' + id,
    file_name: filename, occurred_on: '2026-02-11', method: owner + id + ' portal', version_name: 'Published',
    checksum: createHash('sha256').update(bytes(filename)).digest('hex'),
  };
}

function response({ owner, id, kind }: RequestInfo, revision: string) {
  const reference = (application: number) => ({
    application_id: application, user_id: owner, event_id: 'submitted' + application, resume_version_id: 'sent-' + application,
    resume_versions: { id: 'sent-' + application, name: 'Published', user_id: owner },
  });
  const selected = reference(id);
  switch (kind) {
    case 'list': return [1, 2].map(key => ({
      id: key, user_id: owner, company_name: 'Studio ' + key, job_title: 'Engineer', status: 'interview',
      date_applied: '2026-02-11', job_link: 'https://example.test/jobs/' + key,
      application_resume_versions: { resume_versions: { id: 'draft', name: 'Next draft', user_id: owner } },
    }));
    case 'choice': return { ...selected, confirmed_file_event: selected.event_id };
    case 'references': return [reference(1), reference(2)];
    case 'draft': return { id: 'draft', user_id: owner, resume_text: 'Different draft' };
    case 'text': return {
      ...selected, confirmed_file_event: selected.event_id, resume_events: event(owner, id, 'submitted'),
      resume_versions: { ...selected.resume_versions, resume_text: revision + owner + id + ' submitted' },
    };
    case 'activity': return [{ ...event(owner, id, 'activity'), method: revision + owner + id + ' portal' }];
    default: {
      const row = event(owner, id, kind === 'submitted file' ? 'submitted' : 'activity');
      return { ...row, document: String.raw`\x` + bytes(row.file_name).toString('hex') };
    }
  }
}

function requestInfo(url: string): RequestInfo {
  const { pathname, searchParams } = new URL(url);
  const columns = searchParams.get('select') ?? '';
  const eq = (key: string) => searchParams.get(key)?.slice(3);
  const owner = eq('user_id') ?? '';
  const id = Number(eq('application_id'));
  function kind(): RequestKind {
    if (pathname.endsWith('/applications')) return 'list';
    if (pathname.endsWith('/resume_versions')) return 'draft';
    if (pathname.endsWith('/resume_confirmations')) {
      if (columns.includes('resume_text')) return 'text';
      return columns.includes('confirmed_file_event') ? 'choice' : 'references';
    }
    if (!pathname.endsWith('/resume_events')) throw new Error('Unexpected query');
    if (!columns.includes('document')) return 'activity';
    return eq('id') === 'submitted' + id ? 'submitted file' : 'activity file';
  }
  return { kind: kind(), id, owner, columns };
}

function Navigation() {
  const navigate = useNavigate();
  return <>
    <button onClick={() => navigate(-1)}>Back</button>
    <button onClick={() => navigate(1)}>Forward</button>
  </>;
}

const view = (owner: string) => (
  <MemoryRouter><Navigation /><VerifiedOwner.Provider value={owner ? { id: owner } : undefined}><Dashboard /></VerifiedOwner.Provider></MemoryRouter>
);

function setup(intercept?: (request: RequestInfo) => Response | Promise<Response> | undefined) {
  const requests: RequestInfo[] = [];
  const deliveries: string[] = [];
  const blobs: Blob[] = [];
  const logs = ['error', 'warn', 'log'].map(key => vi.spyOn(console, key as 'error' | 'warn' | 'log').mockImplementation(() => {}));
  vi.spyOn(URL, 'createObjectURL').mockImplementation(file => { blobs.push(file as Blob); return 'blob:synthetic'; });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    deliveries.push(this.download);
  });
  vi.stubGlobal('fetch', async (url: string) => {
    const info = requestInfo(url);
    requests.push(info);
    return intercept?.(info) ?? Response.json(response(info, 'fresh '));
  });
  auth.owner = 'A';
  const app = render(view('A'));
  function switchTo(owner: string) {
    auth.owner = owner;
    app.rerender(view(owner));
  }
  return { requests, deliveries, blobs, logs, switchTo, unmount: app.unmount };
}

async function openFirst() {
  const details = await screen.findByRole('button', { name: 'Details for Engineer at Studio 1' });
  await act(async () => { fireEvent.click(details); });
}

//= openspec/changes/align-application-dashboard/specs/align-application-dashboard/spec.md#requirement-application-details
//# The dashboard SHALL use a focus-retaining native disclosure button for each application and label draft resume, submitted resume and job description separately.
it('keeps focus, labels each value and leaves the disclosure alone during inner actions', async () => {
  const user = userEvent.setup();
  const { requests } = setup();
  const details = await screen.findByRole('button', { name: /Details for Engineer at Studio 1/ });
  await waitFor(() => expect(requests.map(r => r.kind)).toEqual(['list', 'references']));
  for (const request of requests) expect(request.columns).not.toMatch(/resume_text|description|document|checksum|file_name|\*/);
  expect(details).toHaveAttribute('aria-expanded', 'false');
  expect(await screen.findAllByText('Published')).toHaveLength(2);
  expect(screen.queryByText('Next draft')).toBeNull();
  expect(screen.queryByText('fresh A1 submitted')).toBeNull();
  expect(screen.queryByRole('button', { name: /Download original/ })).toBeNull();
  details.focus();
  await user.keyboard('{Enter}');
  expect(await screen.findByText('fresh A1 submitted')).toBeVisible();
  expect(details).toHaveFocus();
  expect(details).toHaveAttribute('aria-expanded', 'true');
  expect(document.getElementById(details.getAttribute('aria-controls')!)).toBeVisible();
  expect(screen.getByText('Draft resume').nextElementSibling).toHaveTextContent('Next draft');
  expect(screen.getByText('Submitted resume', { selector: 'dt' }).nextElementSibling).toHaveTextContent('Published');
  expect(screen.getByText('Job description').nextElementSibling).toHaveTextContent('Check workspace');
  expect(screen.getByRole('link', { name: 'Job posting' })).toHaveAttribute('href', 'https://example.test/jobs/1');
  expect(screen.getByText(/fresh A1 portal/)).toBeVisible();
  expect(screen.queryByText('Different draft')).toBeNull();
  expect(requests.some(request => request.kind.includes('file'))).toBe(false);
  await user.keyboard(' ');
  expect(details).toHaveFocus();
  expect(details).toHaveAttribute('aria-expanded', 'false');
  await user.click(details);
  await user.click(await screen.findByText('Frozen resume and description'));
  expect(details).toHaveAttribute('aria-expanded', 'true');
  toggle(2);
  expect(details).toHaveAttribute('aria-expanded', 'false');
  expect(await screen.findByText('fresh A2 submitted')).toBeVisible();
  expect(screen.queryByText(/A1 portal/)).toBeNull();
});

const transitions = ['collapse', 'row', 'filter', 'status', 'sign out', 'account', 'account round trip', 'unmount', 'reload'] as const;
type Transition = typeof transitions[number];

async function leave(transition: Transition, fixture: ReturnType<typeof setup>) {
  switch (transition) {
    case 'collapse': toggle(); break;
    case 'row': toggle(2); break;
    case 'filter':
      fireEvent.change(screen.getByRole('textbox', { name: 'Search by job title or company' }), { target: { value: 'Studio 2' } });
      fireEvent.change(screen.getByRole('textbox', { name: 'Search by job title or company' }), { target: { value: '' } });
      break;
    case 'status':
      fireEvent.click(button('Offers 0'));
      await screen.findByText('No applications match this filter');
      fireEvent.click(button('Clear filter'));
      break;
    case 'sign out':
      fixture.switchTo('');
      expect(screen.queryByRole('list')).toBeNull();
      fixture.switchTo('B');
      break;
    case 'account': fixture.switchTo('B'); break;
    case 'account round trip':
      fixture.switchTo('B');
      await openFirst();
      await screen.findByText('fresh B1 submitted');
      fixture.switchTo('A');
      break;
    case 'reload': fireEvent.focus(window); break;
    case 'unmount':
      fixture.unmount();
      render(view('A'));
      break;
  }
  await openFirst();
  await screen.findByText('fresh ' + auth.owner + '1 submitted');
  await screen.findByText(new RegExp('fresh ' + auth.owner + '1 portal'));
}

//= openspec/changes/align-application-dashboard/specs/align-application-dashboard/spec.md#requirement-private-submission-reads
//# The dashboard SHALL load resume text and activity only for the expanded application of the verified owner and discard stale results and failures when the selection, submission or account changes.
//= openspec/changes/align-application-dashboard/specs/align-application-dashboard/spec.md#requirement-original-delivery
//# The dashboard SHALL fetch an original only on explicit request and deliver only the selected, checksum-verified event file while its owner, application and submission remain current.
const paths = ['text', 'activity', 'submitted file', 'activity file'] as const;
const races = paths.flatMap(path => transitions.flatMap(transition =>
  ['success', 'failure'].map(outcome => ({ path, transition, outcome }))));

it.each(races)('discards late $path $outcome after $transition, including when reopened', async ({ path, transition, outcome }) => {
  let release!: () => void;
  let pending = true;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const fixture = setup(request => {
    if (request.kind !== path || !pending) return;
    pending = false;
    return gate.then(() => outcome === 'failure' ? denied() : Response.json(response(request, 'late ')));
  });
  await openFirst();
  const isFile = path.endsWith('file');
  const filename = () => auth.owner + '1-' + path.split(' ')[0] + '.pdf';
  if (isFile) fireEvent.click(await screen.findByRole('button', { name: 'Download original · ' + filename() }));
  await waitFor(() => expect(pending).toBe(false));
  await leave(transition, fixture);
  await act(async () => {
    release();
    await gate;
    await new Promise(resolve => setTimeout(resolve, 10));
  });
  expect(screen.queryByText(/late |Unable to|Could not load|private failure/)).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByText('fresh ' + auth.owner + '1 submitted')).toBeVisible();
  expect(fixture.deliveries).toEqual([]);
  expect(fixture.blobs).toEqual([]);
  if (isFile) {
    fireEvent.click(button('Download original · ' + filename()));
    await waitFor(() => expect(fixture.deliveries).toEqual([filename()]));
    expect(await fixture.blobs[0].text()).toBe(bytes(filename()).toString());
  }
  expect(fixture.requests.filter(request => request.kind === path).length).toBeGreaterThan(1);
  expect(fixture.deliveries).toHaveLength(isFile ? 1 : 0);
  expect(fixture.logs.flatMap(log => log.mock.calls)).toEqual([]);
});

it.each(paths)('lets the new owner retry a failed %s without using the prior account', async path => {
  let fail = true;
  const fixture = setup(r => r.owner === 'B' && r.kind === path && fail ? denied() : undefined);
  await openFirst();
  await screen.findByText('fresh A1 submitted');
  fixture.switchTo('B');
  await openFirst();
  const filename = 'B1-' + path.split(' ')[0] + '.pdf';
  if (path.endsWith('file')) fireEvent.click(await screen.findByRole('button', { name: 'Download original · ' + filename }));
  await screen.findByRole('alert');
  expect(screen.queryByText(/fresh A1/)).toBeNull();
  expect(fixture.deliveries).toEqual([]);
  fail = false;
  if (path === 'text') {
    toggle();
    toggle();
    await screen.findByText('fresh B1 submitted');
  } else if (path === 'activity') {
    fireEvent.click(button('Retry activity'));
    await screen.findByText(/fresh B1 portal/);
  } else {
    fireEvent.click(button('Download original · ' + filename));
    await waitFor(() => expect(fixture.deliveries).toEqual([filename]));
    expect(await fixture.blobs[0].text()).toBe(bytes(filename).toString());
  }
  expect(screen.queryByRole('alert')).toBeNull();
});

it.each(['missing', 'wrong event', 'wrong owner', 'wrong application', 'wrong version', 'wrong filename', 'corrupt'])(
  'does not substitute another original when the requested file is %s', async problem => {
    const fixture = setup(request => {
      if (request.kind !== 'submitted file') return;
      const row = event('A', 1, 'submitted');
      const document = String.raw`\x` + bytes(row.file_name).toString('hex');
      const changes = new Map<string, object>([
        ['missing', { document: null }], ['wrong event', { id: 'other' }], ['wrong owner', { user_id: 'B' }],
        ['wrong application', { application_id: 2 }], ['wrong version', { version_id: 'draft' }],
        ['wrong filename', { file_name: 'draft.pdf' }], ['corrupt', { document: String.raw`\x00` }],
      ]);
      return Response.json({ ...row, document, ...changes.get(problem) });
    });
    await openFirst();
    fireEvent.click(await screen.findByRole('button', { name: 'Download original · A1-submitted.pdf' }));
    await screen.findByRole('alert');
    expect(fixture.requests.filter(r => r.kind.endsWith('file')).map(r => r.kind)).toEqual(['submitted file']);
    expect(fixture.deliveries).toEqual([]);
  },
);

it('requires a verified owner and scopes both reads even on fallback', async () => {
  const requests: URL[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    requests.push(new URL(url));
    return requests.length === 1 ? denied() : Response.json(response({ ...requestInfo(url), owner: 'B' }, 'foreign'));
  });
  const app = render(view(''));
  expect(requests).toHaveLength(0);
  app.rerender(view('A'));
  await screen.findByRole('alert');
  expect(requests.map(r => r.searchParams.get('user_id'))).toEqual(['eq.A', 'eq.A']);
  expect(screen.queryByText('Studio 1')).toBeNull();
});

it.each(['references', 'text', 'draft', 'activity'] as const)('rejects a mismatched owner in %s', async kind => {
  setup(request => request.kind === kind ? Response.json(response({ ...request, owner: 'B' }, 'foreign')) : undefined);
  await openFirst();
  if (kind === 'references') {
    await screen.findByText(/Submitted resumes are temporarily unavailable/);
    expect(screen.getAllByTitle('Unavailable')).toHaveLength(2);
    expect(screen.queryByText('Published')).toBeNull();
  }
  else if (kind === 'draft') await screen.findByText(/Linked draft unavailable/);
  else await screen.findByRole('alert');
  expect(screen.queryByText(/foreign/)).toBeNull();
  expect(button(/Edit Engineer at Studio 1/)).toBeVisible();
});

it.each(['success', 'failure'])('ignores a delayed confirmation %s after an account switch', async outcome => {
  let finish!: () => void;
  const delayed = new Promise<void>(resolve => { finish = resolve; });
  const fixture = setup(request => {
    if (request.kind === 'references' && request.owner === 'A') {
      return delayed.then(() => outcome === 'failure' ? denied() : Response.json(response(request, 'late')));
    }
  });
  await openFirst();
  await screen.findByText('Checking…', { selector: 'dd' });
  fixture.switchTo('B');
  await openFirst();
  await screen.findByText('fresh B1 submitted');
  await act(async () => { finish(); await delayed; });
  expect(screen.queryByText(/Submitted resumes are temporarily unavailable|late/)).toBeNull();
  expect(screen.getByText('fresh B1 submitted')).toBeVisible();
  expect(fixture.requests.filter(r => r.kind === 'text').map(r => r.owner)).toEqual(['B']);
});

it('rejects a changed confirmation event even for the same version and owner', async () => {
  setup(request => request.kind === 'text' ? Response.json({ ...response(request, 'late'), event_id: 'different' }) : undefined);
  await openFirst();
  await screen.findByRole('alert');
  expect(screen.queryByText('late A1 submitted')).toBeNull();
  expect(screen.queryByRole('button', { name: /A1-submitted.pdf/ })).toBeNull();
});

it.each(['explicit', 'inferred', 'missing', 'mismatch', 'denied', 'changed before request', 'changed before delivery'])(
  'distinguishes an older chosen file from newer activity for the same version (%s)', async choice => {
    const older = { ...event('A', 1, 'submitted'), occurred_on: '2025-01-01' };
    const newer = event('A', 1, 'activity');
    let checks = 0;
    const fixture = setup(request => {
      if (request.kind === 'activity') return Response.json([newer, older]);
      if (request.kind === 'text') {
        const selected = { ...response(request, 'fresh '), resume_events: older };
        if (choice === 'inferred') return Response.json({ ...selected, confirmed_file_event: null });
        if (choice === 'missing') return Response.json({ ...selected, resume_events: null });
        if (choice === 'mismatch') return Response.json({ ...selected, confirmed_file_event: newer.id });
        return Response.json(selected);
      }
      if (request.kind === 'choice') {
        checks++;
        if (choice === 'changed before request' || (choice === 'changed before delivery' && checks === 2)) {
          return Response.json({ ...response(request, ''), confirmed_file_event: newer.id, event_id: newer.id });
        }
      }
      if (choice === 'denied' && request.kind === 'submitted file' && checks === 1) {
        checks++;
        return denied();
      }
    });
    await openFirst();
    await screen.findByText('fresh A1 submitted');
    await screen.findByText('2025-01-01 · employer · A1 portal');
    const fileQueries = () => fixture.requests.filter(r => r.kind.endsWith('file')).map(r => r.kind);
    const delivered = async (index: number, name: string) => {
      await waitFor(() => expect(fixture.deliveries[index]).toBe(name));
      expect(await fixture.blobs[index].text()).toBe(bytes(name).toString());
    };
    const oldButtons = () => screen.getAllByRole('button', { name: 'Download original · ' + older.file_name });
    expect(fileQueries()).toEqual([]);
    if (['inferred', 'missing', 'mismatch'].includes(choice)) {
      expect(screen.getByText(/No confirmed original file available/)).toBeVisible();
      expect(oldButtons()).toHaveLength(1);
      expect(fileQueries()).toEqual([]);
    } else {
      expect(oldButtons()).toHaveLength(2);
      fireEvent.click(oldButtons()[0]);
      if (choice === 'explicit') await delivered(0, older.file_name);
      else {
        await screen.findByRole('alert');
        expect(fixture.deliveries).toEqual([]);
      }
      expect(fileQueries()).toEqual(choice === 'changed before request' ? [] : ['submitted file']);
    }
    const start = fixture.deliveries.length;
    fireEvent.click(button('Download original · ' + newer.file_name));
    await delivered(start, newer.file_name);
    const activity = oldButtons();
    fireEvent.click(activity[activity.length - 1]);
    await delivered(start + 1, older.file_name);
    expect(fileQueries().slice(-2)).toEqual(['activity file', 'submitted file']);
  },
);

it('does not reopen private details or repeat reads on Back and Forward', async () => {
  const fixture = setup();
  fireEvent.click(await screen.findByRole('button', { name: 'Interview 2' }));
  await openFirst();
  await screen.findByText('fresh A1 submitted');
  fireEvent.click(button('Back'));
  await screen.findByRole('button', { name: 'All 2', pressed: true });
  expect(screen.queryByText('fresh A1 submitted')).toBeNull();
  fireEvent.click(button('Forward'));
  await screen.findByRole('button', { name: 'Interview 2', pressed: true });
  expect(button(/Details for Engineer at Studio 1/)).toHaveAttribute('aria-expanded', 'false');
  expect(fixture.requests.filter(r => r.kind === 'text')).toHaveLength(1);
});

it.each(['submitted', 'activity'])('checks the current session before delivering the %s file', async source => {
  const fixture = setup();
  await openFirst();
  auth.owner = 'B';
  fireEvent.click(await screen.findByRole('button', { name: 'Download original · A1-' + source + '.pdf' }));
  await screen.findByRole('alert');
  expect(fixture.deliveries).toEqual([]);
  expect(fixture.blobs).toEqual([]);
});
