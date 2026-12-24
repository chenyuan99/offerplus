import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { preview } from 'vite';

const version = {
  id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  name: 'Engineering',
  created_at: '2026-12-10',
  resume_text:
    'Zoë García · Αθήνα · Москва\nqa@example.test https://example.test\n\nProjects\n' +
    'Built APIs & reduced costs <20% • Java SQL. '.repeat(13) +
    '\n\nEducation\nTest School',
};
const application = {
  id: 42,
  user_id: 'owner',
  company_name: 'Example',
  job_title: 'Engineer',
  date_applied: '2026-12-20',
  status: 'interview',
  resume_confirmations: { resume_version_id: version.id },
  application_resume_versions: { resume_versions: { id: version.id, name: version.name } },
};
const event = {
  id: 'example',
  application_id: 42,
  kind: 'employer',
  occurred_on: '2026-12-21',
  method: 'Portal',
  version_id: version.id,
  version_name: version.name,
  resume_text: version.resume_text,
  description: 'Original Java role',
};

async function workspace(t) {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: 'block' });
  page.setDefaultTimeout(7000);
  const user = { id: 'owner', email: 'candidate@example.test', app_metadata: {}, user_metadata: {} };
  await page.addInitScript(
    (owner) =>
      localStorage.setItem(
        'sb-auth-auth-token',
        JSON.stringify({
          access_token: 'test',
          refresh_token: 'test',
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user: owner,
        }),
      ),
    user,
  );
  const writes = [];
  const actions = [];
  const library = {
    revision: 1,
    content: {
      schema: 1,
      profiles: [],
      entries: [
        {
          id: 'entry',
          category: 'Projects',
          organization: 'Example',
          source: 'Designed Kafka streams',
          wording: 'Built Kafka integrations',
          skills: ['Kafka'],
        },
      ],
    },
  };
  await page.route('**/*', (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.hostname === '127.0.0.1') return route.continue();
    if (url.hostname !== 'auth.example.test') return route.abort();
    if (req.method() === 'POST' && url.pathname.endsWith('/rpc/record_product_usage')) {
      const body = req.postDataJSON();
      assert.deepEqual(Object.keys(body), ['p_action']);
      actions.push(body.p_action);
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
    }
    const one = url.searchParams.has('id');
    const tables = {
      user,
      applications: one ? application : [application],
      profiles: { resume_text: 'Base' },
      resume_versions: one ? version : [version],
      resume_opportunities: { description: 'Current description' },
      resume_events: [event],
      career_libraries: library,
      referral_contacts: [
        {
          id: 'contact',
          employer: 'Example',
          contact_value: 'test@example.test',
          channel: 'Email',
          referral_requests: [{ stage: 'draft' }],
        },
      ],
      referral_requests: [
        {
          id: 'request',
          contact_id: 'contact',
          application_id: 42,
          stage: 'draft',
          follow_up_on: null,
          created_at: '2026-01-01',
        },
      ],
      referral_resumes: null,
      saved_jobs: [{ id: version.id, created_at: '2026-12-23', source: 'swelist', company_name: 'Acme', job_title: 'Developer', job_url: 'https://example.test/job' }],
      tailor_listing: { applicationId: 42 },
    };
    if (req.method() === 'POST') writes.push([url.pathname, req.postDataJSON()]);
    return route.fulfill({
      json: tables[url.pathname.split('/').at(-1)] ?? [],
      headers: { 'access-control-allow-origin': '*' },
    });
  });
  const goto = (path) => page.goto(new URL(path, server.resolvedUrls.local[0]).href);
  const click = (name) => page.getByRole('button', { name, exact: true }).click();
  return { page, goto, click, writes, actions };
}

test('local document extraction, pagination and downloads use the same frozen content', async (t) => {
  const { page, goto, click, writes } = await workspace(t);
  await goto('/resumegpt');
  const select = page.getByLabel('Load a saved resume');
  const open = async () => {
    await page.getByText('Matches profile').waitFor();
    await select.selectOption({ label: version.name });
    await click('Preview and export');
  };
  await open();
  const verified = page.getByText('PDF and DOCX text verified', { exact: true });
  await verified.waitFor({ timeout: 20000 });
  for (const ext of ['pdf', 'docx']) {
    const [file] = await Promise.all([page.waitForEvent('download'), click('Download resume.' + ext)]);
    assert.equal(await file.failure(), null);
  }
  await page.getByText('Section order', { exact: true }).click();
  await page.getByRole('button', { name: 'Move up' }).nth(2).click();
  await verified.waitFor();
  await page.setViewportSize({ width: 320, height: 850 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  const previous = version.resume_text;
  try {
    version.resume_text = '• Delivered SQL projects\n'.repeat(55);
    await page.reload();
    await open();
    await page.getByText(/Page target exceeded/).waitFor({ timeout: 20000 });
    assert.equal(await page.getByText('Download resume.pdf').count(), 0);
    await page.getByLabel('Page target').selectOption('2');
    await verified.waitFor();
    version.resume_text = 'Unsupported ' + String.fromCodePoint(0x10ffff);
    await page.reload();
    await open();
    await page.getByText(/Could not verify this export/).waitFor({ timeout: 20000 });
    assert.deepEqual(writes, []);
  } finally {
    version.resume_text = previous;
  }
});

test('saved jobs, history, interview and writing entry points retain owner context', async (t) => {
  const { page, goto, click, writes, actions } = await workspace(t);
  await goto('/job-postings?listing=old');
  await page.waitForURL('**/saved-jobs');
  await page.getByText('Acme · swelist').waitFor();
  const resumeLink = page.getByRole('link', { name: 'Open in ResumeGPT' });
  assert.equal(await resumeLink.getAttribute('href'), '/resumegpt?savedJobId=' + version.id);
  await click('Add job');
  await page.getByLabel('Company', { exact: true }).fill('Example');
  await page.getByLabel('Job title').fill('Engineer');
  await page.getByLabel('Job link').fill('https://example.test/role');
  await click('Save job');
  await page.getByText('Already in your applications.', { exact: false }).first().waitFor();
  await page.getByRole('status').getByRole('link', { name: 'Open in ResumeGPT' }).click();
  await page.waitForURL('**/resumegpt?applicationId=42');
  assert.equal(writes[0][1].reviewed, '');
  await click('Submission history and exports');
  await page.getByText(/Text only · No file on record/).waitFor();
  await click('Compare with draft');
  await page.getByText('No line changes.').waitFor();
  await goto('/dashboard');
  await click('Submission activity');
  await click('Compare with draft');
  await page.getByText('No line changes.').waitFor();
  await page.getByRole('link', { name: 'Prepare from submitted resume' }).click();
  await page.getByText('Original role requirements').click();
  await page.getByText('Original Java role', { exact: true }).first().waitFor();
  await goto('/jobgpt?applicationId=42');
  for (const name of ['Cover letter', 'Application answer', 'Recruiter reply']) {
    await click(name);
    assert.ok((await page.getByLabel('Your Prompt').inputValue()).startsWith(name));
    assert.equal(await page.getByText('Generate', { exact: true }).isEnabled(), false);
  }
  assert.equal(writes.length, 1);
  assert.deepEqual(actions.filter(action => action.startsWith('saved_jobs.')), ['saved_jobs.open', 'saved_jobs.resume']);
  for (const action of ['resumegpt.open', 'dashboard.open', 'jobgpt.open']) assert.ok(actions.includes(action), action);
});

test('career evidence, referral drafting and capture are explicit from each entry point', async (t) => {
  const { page, goto, click, writes } = await workspace(t);
  await goto('/resumegpt');
  await page.getByText('Matches profile').waitFor();
  const resume = page.getByLabel('Resume text', { exact: true });
  await resume.fill('Java');
  await page.getByLabel('Job description', { exact: true }).fill('Java Kafka');
  await click('Analyze match');
  await click('Career library and requirement evidence');
  await page.getByText('kafka · Available in library').click();
  await click('Add to draft');
  await click('Accept addition');
  await page.getByText('kafka · In draft').waitFor();
  assert.equal(await resume.inputValue(), 'Java\nBuilt Kafka integrations');
  await click('Undo addition');
  assert.equal(await resume.inputValue(), 'Java');
  await page.getByText('Role profiles', { exact: true }).click();
  await page.getByLabel('Role name').fill('Streaming');
  await page.getByLabel(/Example · Built Kafka/).check();
  await click('Assemble preview');
  assert.match(await page.getByLabel('Editable role preview').inputValue(), /Built Kafka integrations/);
  await goto('/referrals');
  await click('Role, resume and message');
  await page.getByLabel('Referral resume').selectOption(version.id);
  await click('Review with JobGPT');
  assert.ok(!(await page.getByLabel('Review the exact JobGPT prompt').inputValue()).includes('test@example.test'));
  await goto('/add-application');
  await click('Choose or tailor resume');
  await page.getByLabel('Resume after saving').selectOption('tailor');
  assert.deepEqual(writes, []);
});
