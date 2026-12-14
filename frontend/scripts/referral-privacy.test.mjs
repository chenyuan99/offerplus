import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { build } from 'vite';

//= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-local-preview
//# The importer SHALL preview selected Markdown locally without following embedded links and clear the preview on cancel or identity change.
//= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-session-and-deletion
//# The manager SHALL clear session data on exit and remove only the confirmed contact and its linked requests.
//= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-external-access
//# Referral data SHALL stay out of extension, MCP, AI and automatic messaging flows.
test('an untrusted Markdown preview makes no requests and leaves no browser state', async t => {
  const built = await build({
    configFile: false, logLevel: 'error',
    build: { write: false, lib: {
      entry: 'src/referrals/importSession.ts', name: 'Referrals', formats: ['iife'],
    } },
  });
  const bundle = [built].flat()[0].output.find(item => item.type === 'chunk').code;
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: 'block' });
  const marker = process.env.REFERRAL_TEST_MARKER || randomUUID();
  const leaks = [];
  page.on('console', msg => { if (msg.text().includes(marker)) leaks.push('console'); });
  page.on('pageerror', () => leaks.push('error'));
  const origin = 'https://preview.example.invalid';
  await page.route('**/*', route => {
    const req = route.request();
    if (req.isNavigationRequest() && [origin + '/', origin + '/exit'].includes(req.url())) {
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><main></main>' });
    }
    leaks.push('network');
    return route.abort();
  });
  await page.goto(origin);
  await page.addScriptTag({ content: bundle });
  const clean = await page.evaluate(async id => {
    const session = new globalThis.Referrals.ImportSession({
      from() { throw new Error('Unexpected write'); },
    });
    session.changeAccount('first');
    const source = `## Example ${id}\nEmail: ${id}@example.invalid\n![logo](https://example.invalid/${id})`;
    if (session.preview(source) !== 1) return false;
    session.cancel();
    if (session.contact(0)) return false;
    session.preview(source);
    await session.copyDraft(0, { writeText: async () => {} });
    session.changeAccount();
    session.changeAccount('second');
    if (session.contact(0)) return false;
    session.preview(source);
    globalThis.dispatchEvent(new Event('pagehide'));
    return !session.contact(0);
  }, marker);
  assert.ok(clean);
  await page.goto(origin + '/exit');
  await page.goBack();
  await page.reload();
  const persisted = await page.evaluate(async id => {
    const snapshot = [localStorage, sessionStorage, document.cookie, location.href, history.state, document.body.innerText];
    return JSON.stringify(snapshot).includes(id) || (await indexedDB.databases()).length || (await caches.keys()).length;
  }, marker);
  assert.equal(persisted, 0);
  assert.deepEqual(leaks, []);
});

//= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-local-preview
//# The importer SHALL preview selected Markdown locally without following embedded links and clear the preview on cancel or identity change.
test('the import card clears private previews on account changes without egress', async t => {
  const built = await build({
    configFile: false, logLevel: 'error',
    define: {
      'process.env.NODE_ENV': '"production"',
      'import.meta.env.NEXT_PUBLIC_SUPABASE_URL': '"https://storage.example.invalid"',
      'import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY': '"synthetic"',
    },
    build: { write: false, lib: {
      entry: 'scripts/referral-import.fixture.tsx', name: 'ImportPreview', formats: ['iife'],
    } },
  });
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: 'block' });
  const marker = process.env.REFERRAL_TEST_MARKER || randomUUID();
  const leaks = [];
  page.on('console', msg => { if (msg.text().includes(marker)) leaks.push('console'); });
  page.on('pageerror', () => leaks.push('error'));
  await page.route('**/*', route => {
    if (route.request().isNavigationRequest()) {
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' });
    }
    leaks.push('network');
    return route.abort();
  });
  await page.goto('https://preview.example.invalid');
  await page.addScriptTag({ content: [built].flat()[0].output.find(item => item.type === 'chunk').code });
  await page.getByLabel('Choose Markdown file').setInputFiles({
    name: 'sample.md', mimeType: 'text/markdown',
    buffer: Buffer.from(`## Example\nEmail: ${marker}@example.invalid\n![link](https://example.invalid/${marker})`),
  });
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Change account' }).click();
  await page.getByRole('checkbox').waitFor({ state: 'detached' });
  const retained = await page.evaluate(id =>
    JSON.stringify([localStorage, sessionStorage, location.href, history.state, document.body.innerText]).includes(id), marker);
  assert.equal(retained, false);
  assert.deepEqual(leaks, []);
});
