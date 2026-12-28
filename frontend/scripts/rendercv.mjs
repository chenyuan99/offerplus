// Run from frontend after building the offline renderer. All account state lives in this process.
import { tmpdir } from 'node:os';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { strict as assert } from 'node:assert';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { parse } from 'yaml';

async function readInput() {
  const chunks = [];
  let length = 0;
  for await (const chunk of process.stdin) {
    length += chunk.length;
    if (length > 65536) throw new Error('Input exceeds 64 KiB');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const stream = process.argv.includes('--stdin');
const input = stream ? await readInput() : await readFile('../backend/rendercv/fixtures/rich.yml');
const output = stream ? await mkdtemp(join(tmpdir(), 'rendercv-test-')) : undefined;
if (output) console.log(output);
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'example';
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
const url = server.resolvedUrls.local[0];
const user = { id: '00000000-0000-4000-a000-000000000001', email: 'test@example.com', user_metadata: {} };

function render(body) {
  const result = spawnSync(
    join(import.meta.dirname, '../../backend/rendercv/.venv/bin/python'),
    ['-c', 'import gateway,sys; sys.stdout.buffer.write(gateway.render(sys.stdin.buffer.read())[1])'],
    { cwd: '../backend/rendercv', input: body, maxBuffer: 6 * 1024 * 1024 },
  );
  if (result.status !== 0) throw new Error('Renderer invocation failed');
  return result.stdout;
}

async function run(width, theme) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
  page.setDefaultTimeout(35000);
  const versions = [{ id: 'legacy', name: 'Legacy', resume_text: 'Existing resume', created_at: '2026-01-01' }];
  await page.addInitScript(
    ({ user, theme }) => {
      localStorage.setItem('offerplus.theme', theme);
      localStorage.setItem(
        'sb-127-auth-token',
        JSON.stringify({
          user,
          access_token: 'example',
          refresh_token: 'example',
          expires_at: Math.floor(Date.now() / 1000) + 3600,
        }),
      );
    },
    { user, theme },
  );
  await page.route('**/*', async (route) => {
    const request = route.request();
    const address = new URL(request.url());
    if (address.href === url + 'api/rendercv') {
      assert.equal(request.headers().authorization, 'Bearer example');
      const body = render(request.postDataBuffer());
      const pdf = body.subarray(0, 5).toString() === '%PDF-';
      return route.fulfill({ body, status: pdf ? 200 : 422, contentType: pdf ? 'application/pdf' : 'text/plain' });
    }
    if (address.href.startsWith(url)) return route.continue();
    if (address.origin !== process.env.NEXT_PUBLIC_SUPABASE_URL) return route.abort();
    let json = [];
    if (address.pathname === '/auth/v1/user') json = user;
    if (address.pathname === '/rest/v1/profiles') json = [{ resume_text: 'Existing profile' }];
    if (address.pathname === '/rest/v1/resume_versions') {
      if (request.method() === 'POST') {
        const row = request.postDataJSON();
        assert.equal(row.user_id, user.id);
        json = { ...row, id: crypto.randomUUID(), created_at: '2026-01-15' };
        versions.unshift(json);
      } else {
        assert.equal(address.searchParams.get('user_id'), 'eq.' + user.id);
        json = versions;
      }
    }
    return route.fulfill({ json });
  });
  const click = (name) => page.getByRole('button', { name, exact: true }).click();
  const label = (name) => page.getByLabel(name, { exact: true });
  const select = (name) => label('Load a saved resume').selectOption({ label: name });
  const save = async (name) => {
    await label('New version name').fill(name);
    await click('Save RenderCV version');
    await page.waitForFunction(
      (name) => document.querySelector('#saved-resume-version')?.selectedOptions[0]?.textContent === name,
      name,
    );
  };
  async function download(name, base, extension) {
    const event = page.waitForEvent('download');
    await click(name);
    const bytes = await readFile(await (await event).path());
    if (output && width > 500)
      await writeFile(join(output, base + '.' + extension), bytes, { flag: 'wx', mode: 0o600 });
    return bytes;
  }
  async function exportVersion(name, expected) {
    await click('Preview and export');
    const yaml = await download('Download YAML', name, 'yaml');
    assert.ok(yaml.equals(expected));
    await click('Generate RenderCV PDF');
    const pdf = await download('Download RenderCV PDF', name, 'pdf');
    assert.ok(pdf.length > 1000);
    await click('Preview and export');
  }
  await page.goto(url + 'resumegpt');
  await select('Legacy');
  assert.ok((await label('Resume text').inputValue()) === 'Existing resume');
  const upload = label('Import RenderCV YAML');
  await upload.setInputFiles('../backend/rendercv/fixtures/invalid-schema.yaml');
  await page.getByRole('alert').first().waitFor();
  await click('Cancel YAML import');
  assert.equal(versions.length, 1);
  await upload.setInputFiles({ name: 'example.yml', mimeType: 'application/yaml', buffer: input });
  await click('Validate and replace draft');
  await page.getByText('Ready to match and save').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await label('Job description').fill('Software testing');
  await click('Analyze match');
  await page.getByRole('region', { name: 'Resume match results' }).waitFor();
  await save('Base');
  await page.reload();
  await select('Base');
  await exportVersion('base', input);
  const nextName = parse(input.toString()).cv.name === 'Jordan Example' ? 'Alex Example' : 'Jordan Example';
  await label('Name').first().fill(nextName);
  assert.ok(await page.getByRole('button', { name: 'Save RenderCV version' }).isDisabled());
  await click('Validate changes');
  await page.getByText('Ready to match and save').waitFor();
  await save('Edited');
  assert.equal(versions.length, 3);
  const expected = parse(input.toString());
  expected.cv.name = nextName;
  assert.ok(JSON.stringify(parse(versions[0].rendercv_yaml)) === JSON.stringify(expected));
  assert.ok(!versions[0].resume_text.includes('current_date:'));
  await exportVersion('edited', Buffer.from(versions[0].rendercv_yaml));
  await click('Compare versions');
  await page.getByRole('combobox', { name: /Original version/ }).selectOption(versions[1].id);
  await click('Restore Base as draft');
  assert.ok((await label('Name').first().inputValue()) === parse(input.toString()).cv.name);
  await save('Restored');
  assert.ok(Buffer.from(versions[0].rendercv_yaml).equals(input));
  await select('Legacy');
  assert.ok((await label('Resume text').inputValue()) === 'Existing resume');
  await page.close();
  console.log(width, theme, 'passed');
}
try {
  await run(1280, 'light');
  await run(390, 'dark');
} finally {
  await browser.close();
  await server.close();
}
