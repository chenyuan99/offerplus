import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { preview } from 'vite';

const version = {
  id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  user_id: 'owner',
  name: 'Engineering',
  created_at: '2026-12-10',
  resume_text:
    'Zoë García · Αθήνα · Москва\nqa@example.test https://example.test\n\nProjects\n' +
    'Built APIs & reduced costs <20% • Java SQL. '.repeat(13) +
    '\n\nEducation\nTest School',
};
const reference = { id: version.id, user_id: version.user_id, name: version.name };
const application = {
  id: 42,
  user_id: 'owner',
  company_name: 'Example',
  job_title: 'Engineer',
  date_applied: '2026-12-20',
  status: 'interview',
  application_resume_versions: { resume_versions: reference },
};
const workspaceApplication = {
  ...application,
  resume_confirmations: { resume_version_id: version.id },
  application_resume_versions: { resume_version_id: version.id },
};
const event = {
  id: 'example',
  user_id: application.user_id,
  application_id: 42,
  kind: 'employer',
  occurred_on: '2026-12-21',
  method: 'Portal',
  version_id: version.id,
  version_name: version.name,
  resume_text: version.resume_text,
  description: 'Original Java role',
};
const confirmation = {
  user_id: application.user_id,
  application_id: application.id,
  resume_version_id: version.id,
  event_id: event.id,
  resume_versions: reference,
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
    const fields = url.searchParams.get('select') ?? '';
    const selectedApplication = fields.includes('resume_confirmations') ? workspaceApplication : application;
    const tables = {
      user,
      applications: one ? selectedApplication : [selectedApplication],
      profiles: { resume_text: 'Base' },
      resume_versions: one ? version : [version],
      resume_opportunities: { description: 'Current description' },
      resume_events: [event],
      resume_confirmations: fields.includes('resume_text')
        ? { ...confirmation, confirmed_file_event: null, resume_versions: version, resume_events: null }
        : [confirmation],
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
  await openTextOnlyApplication(page, goto);
  await click('Compare with draft');
  await page.getByText('No line changes.').waitFor();
  await page.getByRole('link', { name: 'Prepare from submitted resume' }).click();
  await page.waitForURL('**/jobgpt?applicationId=42&prepare=1');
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

//= openspec/changes/align-application-dashboard/specs/align-application-dashboard/spec.md#requirement-application-details
//# The dashboard SHALL use a focus-retaining native disclosure button for each application and label draft resume, submitted resume and job description separately.
async function openTextOnlyApplication(page, goto) {
  const reads = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.pathname.endsWith('/resume_events') || url.searchParams.get('select')?.includes('resume_text')) {
      reads.push(url);
    }
  });
  await goto('/dashboard');
  const toggle = page.getByRole('button', { name: 'Details for Engineer at Example', exact: true });
  const row = page.getByRole('listitem').filter({ has: toggle });
  await row.getByText('Submitted resume · ' + version.name, { exact: true }).waitFor();
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(await row.getByText('Interview', { exact: true }).count(), 1);
  const prepare = row.getByRole('link', { name: 'Prepare for interview' });
  assert.equal(await prepare.getAttribute('href'), '/jobgpt?applicationId=42&prepare=1');
  assert.equal(await row.getByRole('article').count(), 0);
  assert.deepEqual(reads, []);
  await toggle.press('Enter');
  await row.getByText('Text only · No file on record', { exact: true }).waitFor();
  await row.getByText('No confirmed original file available. Check submission activity.').waitFor();
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  assert.ok(await toggle.evaluate(button => document.activeElement === button));
  assert.equal(await row.getByRole('button', { name: /Download original/ }).count(), 0);
  assert.equal(await row.getByRole('link', { name: /Use this version in JobGPT/ }).getAttribute('href'),
    '/jobgpt?applicationId=42&versionId=' + version.id);
  for (const table of ['resume_events', 'resume_confirmations']) {
    const read = reads.find(url => url.pathname.endsWith('/' + table));
    assert.ok(read?.searchParams.get('select').split(',').includes('user_id'));
    assert.equal(read.searchParams.get('user_id'), 'eq.owner');
    assert.equal(read.searchParams.get('application_id'), 'eq.42');
  }
}

//= openspec/changes/archive-unanswered-applications/specs/application-archive/spec.md#requirement-archive-access
//# The dashboard SHALL exclude archived roles from default lists and counts and let owners search and restore them without losing application data.
test('archive Restore wraps long company and role names on a phone', async (t) => {
  const { page, goto } = await workspace(t);
  await page.setViewportSize({ width: 320, height: 720 });
  const role = 'Engineering'.repeat(15);
  const employer = 'Northwind'.repeat(18);
  let restored = false;
  await page.route('**/rest/v1/applications?*', route => {
    const request = route.request();
    const params = new URL(request.url()).searchParams;
    assert.equal(params.get('user_id'), 'eq.owner');
    assert.equal(params.get('is_archived'), 'eq.true');
    if (request.method() === 'PATCH') {
      assert.equal(params.get('id'), 'eq.42');
      assert.deepEqual(request.postDataJSON(), { archive_exempt: true });
      restored = true;
      return route.fulfill({ json: { id: application.id } });
    }
    return route.fulfill({ json: restored ? [] : [{ ...application, job_title: role, company_name: employer }] });
  });
  await goto('/dashboard?view=archive');
  const restore = page.getByRole('button', { name: `Restore ${role} at ${employer}` });
  await restore.waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  await restore.click();
  const message = page.getByText(`Restored ${role} at ${employer} to Applications.`, { exact: true });
  await message.waitFor();
  assert.ok(await message.evaluate(el => el.scrollWidth <= el.clientWidth));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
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
