import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { parse } from 'yaml';
import { RenderCvEditor } from '../components/RenderCvEditor';
import { editField, inspectYaml, readYaml, renderYaml } from '../services/rendercv';
import { readFileSync } from 'node:fs';
const fixture = (name: string) => readFileSync('../backend/rendercv/fixtures/' + name, 'utf8');
const rich = fixture('rich.yml');
const malformed = fixture('invalid-yaml.yaml');
const invalid = fixture('invalid-schema.yaml');
const { session } = vi.hoisted(() => ({ session: vi.fn() }));
vi.mock('../lib/supabase', () => ({ supabase: { auth: { getSession: session } } }));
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
