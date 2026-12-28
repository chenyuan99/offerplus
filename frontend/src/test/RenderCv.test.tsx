import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Timeline } from '../career/History';
import { record } from '../career/events';
import { download } from '../career/ui';
import { parse } from 'yaml';
import { RenderCvEditor } from '../components/RenderCvEditor';
import { editField, inspectYaml, readYaml, renderYaml } from '../services/rendercv';
import { readFileSync } from 'node:fs';
const fixture = (name: string) => readFileSync('../backend/rendercv/fixtures/' + name, 'utf8');
const rich = fixture('rich.yml');
const malformed = fixture('invalid-yaml.yaml');
const invalid = fixture('invalid-schema.yaml');
const { session } = vi.hoisted(() => ({ session: vi.fn() }));
vi.mock('../lib/supabase', () => ({
  supabase: { auth: { getSession: session } },
}));
vi.mock('../career/events', () => ({
  history: async () => [],
  record: vi.fn(),
}));
vi.mock('../career/ui', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../career/ui')>()),
  download: vi.fn(),
}));
afterEach(() => {
  vi.unstubAllGlobals();
});

//= openspec/changes/support-rendercv-yaml/specs/rendercv-workspace/spec.md#requirement-native-editing
//# ResumeGPT SHALL preview native RenderCV YAML and support structured and source edits while preserving untouched document fields.
it('edits only one scalar and preserves comments, BOM, line endings and nested dates', async () => {
  const source = '\ufeff' + rich.split('\n').join('\r\n');
  for (const name of ['input.YAML', 'input.yml']) {
    expect(await readYaml(new File([source], name))).toBe(source);
  }
  const { fields, text } = inspectYaml(source);
  expect(text).toContain('Zürich');
  expect(text).toContain('community projects');
  expect(text).toContain('2023-08');
  expect(text).not.toMatch(/theme|current_date|Source Sans/);
  const edited = editField(source, fields[0], 'Jordan Example');
  expect(edited).toBe(source.replace('Alex Example', '"Jordan Example"'));
  const expected = parse(source);
  expected.cv.name = 'Jordan Example';
  expect(parse(edited)).toEqual(expected);
  const bullet = fields.find((field) => field.value.includes('Zürich'))!;
  expect(parse(editField(source, bullet, 'One: "two"')).cv.sections['community projects'][0].highlights).toEqual([
    'One: "two"',
  ]);
});

it.each([
  malformed,
  invalid,
  'cv: &x {name: Alex}\nother: *x',
  'cv: {name: !!str Alex}',
  'cv: {name: A, name: B}',
  'cv: {}\n---\ncv: {}',
  'cv: {name: A}\n#' + 'a'.repeat(65536),
])('rejects unsupported YAML before saving', (source) => {
  expect(() => inspectYaml(source)).toThrow();
});

it('rejects non-UTF-8 input and unexpected formats', async () => {
  await expect(readYaml(new File([Uint8Array.of(255)], 'bad.yaml'))).rejects.toThrow('UTF-8');
  await expect(readYaml(new File([rich], 'bad.txt'))).rejects.toThrow();
});

it('keeps advanced source changes separate until the server validates them', async () => {
  const change = vi.fn();
  render(<RenderCvEditor owner="owner" source={rich} text="Example" change={change} />);
  const next = rich.replace('classic', 'moderncv');
  fireEvent.change(screen.getByLabelText('RenderCV YAML source'), { target: { value: next } });
  expect(change).toHaveBeenCalledWith('', null, next);
  change.mockClear();
  session.mockResolvedValue({ data: { session: { user: { id: 'owner' }, access_token: 'example' } } });
  const fetcher = vi.fn().mockResolvedValue(new Response('schema', { status: 422 }));
  vi.stubGlobal('fetch', fetcher);
  const { rerender } = render(<RenderCvEditor owner="owner" source={next} text="" change={change} />);
  fireEvent.click(screen.getByText('Validate changes'));
  expect((await screen.findByRole('alert')).textContent).toContain('RenderCV 2.8');
  expect(change).not.toHaveBeenCalled();
  expect(fetcher).toHaveBeenCalledWith(
    '/api/rendercv',
    expect.objectContaining({ body: next, redirect: 'error' }),
  );
  rerender(<RenderCvEditor owner="owner" source={malformed} text="" change={change} />);
  expect(screen.getByText('Validate changes')).toBeDisabled();
});

it('never sends after an account change or treats a server error as a PDF', async () => {
  session.mockResolvedValue({ data: { session: { user: { id: 'other' } } } });
  const fetcher = vi.fn().mockResolvedValue(new Response('private error', { status: 200 }));
  vi.stubGlobal('fetch', fetcher);
  await expect(renderYaml(rich, 'owner')).rejects.toThrow('Sign in');
  expect(fetcher).not.toHaveBeenCalled();
  await expect(renderYaml(rich, 'other')).rejects.toThrow('unavailable');
});

it('retains custom render paths and switches verbatim across field edits', () => {
  const preferences = '  render_command:\n    pdf_path: ../out/custom.pdf\n    dont_generate_pdf: true\n';
  const source = rich + preferences;
  const preview = inspectYaml(source);
  expect(preview.hasOutputSettings).toBe(true);
  expect(preview.text).not.toContain('custom.pdf');
  expect(editField(source, preview.fields[0], 'Jordan Example')).toBe(
    rich.replace('Alex Example', '"Jordan Example"') + preferences,
  );
});

function mockRenderer() {
  session.mockResolvedValue({
    data: { session: { user: { id: 'owner' }, access_token: 'example' } },
  });
  const fetcher = vi.fn().mockResolvedValue(
    new Response('%PDF-example', {
      headers: { 'Content-Type': 'application/pdf' },
    }),
  );
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}

it('keeps edits pending until the renderer accepts the replacement', async () => {
  const fetcher = mockRenderer();
  const change = vi.fn();
  render(<RenderCvEditor owner="owner" text="Earlier draft" change={change} />);
  fireEvent.change(screen.getByLabelText('Import RenderCV YAML'), {
    target: { files: [new File([rich], 'review.yml')] },
  });
  fireEvent.change(await screen.findByDisplayValue('Alex Example'), {
    target: { value: 'Jordan Example' },
  });
  expect(change).not.toHaveBeenCalled();
  expect(fetcher).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Validate and replace draft'));
  const edited = rich.replace('Alex Example', '"Jordan Example"');
  await waitFor(() => expect(change).toHaveBeenCalledWith(inspectYaml(edited).text, null, edited));
  expect(fetcher).toHaveBeenCalledWith('/api/rendercv', expect.objectContaining({ body: edited }));
});

it('keeps the original attachment and downloaded YAML tied to the selected version', async () => {
  const fetcher = mockRenderer();
  const job = {
    applicationId: 1,
    savedJobId: null,
    company: 'Example',
    title: 'Engineer',
    description: 'Build',
    draftId: null,
    confirmedId: null,
  };
  const version = {
    id: 'first',
    name: 'First',
    created_at: '',
    resume_text: 'Alex',
    rendercv_yaml: rich,
  };
  const recording = { job, owner: 'owner', draft: '', version };
  const { rerender } = render(<Timeline owner="owner" application={1} recording={recording} />);
  fireEvent.click(await screen.findByText('Preview and export'));
  fetcher.mockRejectedValueOnce(new Error('offline'));
  fireEvent.click(screen.getByText('Generate RenderCV PDF'));
  expect(await screen.findByRole('alert')).toHaveTextContent('unavailable');
  fireEvent.click(screen.getByText('Generate RenderCV PDF'));
  fireEvent.click(await screen.findByText('Download RenderCV PDF'));
  expect(download).toHaveBeenCalledWith(expect.any(File), 'rendercv.pdf');
  fireEvent.click(screen.getByText('Use RenderCV PDF for history'));
  fireEvent.change(screen.getByLabelText('Method'), {
    target: { value: 'Portal' },
  });
  fireEvent.click(screen.getByText('Record past event · First'));
  await screen.findByText('History updated.');
  expect(record).toHaveBeenCalledWith(
    'owner',
    job,
    version,
    expect.objectContaining({ method: 'Portal' }),
    expect.any(File),
  );
  const attachment = vi.mocked(record).mock.calls[0][4]!;
  expect(attachment).toBe(vi.mocked(download).mock.calls[0][0]);
  expect(await attachment.text()).toBe('%PDF-example');
  const next = {
    ...version,
    id: 'second',
    rendercv_yaml: rich.replace('Alex', 'Jordan'),
  };
  rerender(<Timeline owner="owner" application={1} recording={{ ...recording, version: next }} />);
  fireEvent.click(screen.getByText('Preview and export'));
  expect(screen.queryByText('Download RenderCV PDF')).toBeNull();
  fireEvent.click(screen.getByText('Download YAML'));
  expect(download).toHaveBeenCalledWith(expect.any(Blob), 'resume.yaml');
  expect(await vi.mocked(download).mock.calls[1][0].text()).toBe(next.rendercv_yaml);
});
