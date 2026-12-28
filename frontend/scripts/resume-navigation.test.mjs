import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const user = { id: '00000000-0000-4000-a000-000000000001', email: 'fixture@example.test', user_metadata: {} };
const a = { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', name: 'First', resume_text: 'Java SQL', created_at: '2026-01-01' };
const b = { ...a, id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', name: 'Second', resume_text: 'React' };
const link = { resume_version_id: a.id };
const first = { id: 42, company_name: 'Example', date_applied: '2026-01-01', job_title: 'Backend',
  application_resume_versions: link, resume_confirmations: link };
const second = { ...first, id: 43, job_title: 'Frontend' };
const saved = { id: 'cccccccc-cccc-cccc-cccc-cccccccccccc', company_name: 'Example', job_title: 'Design', created_at: '2026-01-02', application_id: null };

//= openspec/changes/improve-resume-workflows/specs/resume-workflows/spec.md#requirement-job-selection
//# ResumeGPT SHALL open owner-scoped opportunities by ID and let users retain, save or discard edits before switching.
test('keeps the selected version and description together through browser history', async t => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54321';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'example';
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' });
  t.after(() => server.close());
  await server.listen();
  const url = server.resolvedUrls.local[0];
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: 'block' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(35000);
  await page.addInitScript(user => {
    localStorage.setItem('sb-127-auth-token', JSON.stringify({
      user, access_token: 'example', refresh_token: 'example', expires_at: Math.floor(Date.now() / 1000) + 3600,
    }));
  }, user);
  const writes = [];
  await page.route('**/*', route => {
    const request = route.request();
    const address = new URL(request.url());
    if (address.href.startsWith(url)) return route.continue();
    if (address.origin !== process.env.NEXT_PUBLIC_SUPABASE_URL) return route.abort();
    const table = address.pathname.split('/').at(-1);
    if (request.method() !== 'GET' && ['application_resume_versions', 'resume_confirmations', 'resume_opportunities'].includes(table)) {
      writes.push(table);
    }
    if (table === 'user') return route.fulfill({ json: user });
    const rows = {
      profiles: [{ resume_text: 'Profile' }],
      applications: [first, second],
      application_resume_versions: [first, second].map(row => ({ application_id: row.id, ...link })),
      saved_jobs: [saved],
      resume_versions: [a, b],
      resume_opportunities: [
        { application_id: first.id, description: 'Original' },
        { application_id: second.id, description: 'Other job' },
        { saved_job_id: saved.id, description: 'Bookmark', draft_version_id: a.id },
      ],
    }[table] ?? [];
    const matches = rows.filter(row => ['id', 'application_id', 'saved_job_id'].every(key => {
      const filter = address.searchParams.get(key);
      return !filter?.startsWith('eq.') || filter === 'eq.' + row[key];
    }));
    const single = request.headers().accept?.includes('vnd.pgrst.object');
    return route.fulfill({ json: single ? matches[0] : matches });
  });
  const label = name => page.getByLabel(name, { exact: true });
  const click = name => page.getByRole('button', { name }).click();
  const versions = label('Load a saved resume');
  const description = label('Job description');
  async function expectWorkspace(target, text, version) {
    await page.waitForURL(url + 'resumegpt?' + target);
    await page.waitForFunction(value => document.querySelector('#job-description')?.value === value, text);
    await versions.locator('option[value="' + b.id + '"]').waitFor({ state: 'attached' });
    assert.equal(await versions.inputValue(), version.id);
    assert.equal(await label('Resume text').inputValue(), version.resume_text);
  }

  await page.goto(url + 'resumegpt?applicationId=42');
  await expectWorkspace('applicationId=42', 'Original', a);
  await versions.selectOption(b.id);
  await description.fill('Edited');
  await click('Switch job');
  await click('Frontend');
  await click('Keep edits and switch');
  await expectWorkspace('applicationId=43', 'Other job', a);
  await page.goBack();
  await expectWorkspace('applicationId=42', 'Edited', b);
  await page.goForward();
  await expectWorkspace('applicationId=43', 'Other job', a);
  await click('Switch job');
  await click('Design · Example');
  await expectWorkspace('savedJobId=' + saved.id, 'Bookmark', a);
  await versions.selectOption(b.id);
  await description.fill('Saved job edits');
  await page.goBack();
  await expectWorkspace('applicationId=43', 'Other job', a);
  await page.goForward();
  await expectWorkspace('savedJobId=' + saved.id, 'Saved job edits', b);
  await click('Switch job');
  await click('Backend · Example');
  await click('Discard and switch');
  await expectWorkspace('applicationId=42', 'Edited', b);
  await page.goBack();
  await expectWorkspace('savedJobId=' + saved.id, 'Bookmark', a);
  assert.deepEqual(writes, []);
  assert.deepEqual(errors, []);
});
