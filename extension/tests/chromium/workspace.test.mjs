import { test } from 'node:test'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:https'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import assert from 'node:assert/strict'

const owner = '00000000-0000-4000-a000-000000000001'
const grantId = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'
const first = {
  id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  name: 'Studio',
  resume_text: 'Private sample\nJava SQL',
  created_at: '2026-01-01',
}
const yaml = 'cv:\n  name: Private sample\n  headline: Java SQL\n'
const second = { ...first, id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', name: 'Product', rendercv_yaml: yaml }
const link = { application_id: 42, resume_version_id: first.id }
const user = { id: owner, email: 'fixture@example.test', user_metadata: {} }
const job = {
  id: 42,
  company_name: 'Juniper Studio',
  date_applied: '2026-01-01',
  job_title: 'Product designer',
  application_resume_versions: link,
}
const events = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'].map((id, i) => {
  const bytes = Buffer.from('%PDF-1.4 ' + i + ' endobj %%EOF')
  return {
    id,
    user_id: owner,
    ...link,
    kind: 'employer',
    occurred_on: '2026-01-0' + (i + 1),
    method: 'Portal',
    employer: job.company_name,
    role: job.job_title,
    description: 'Original',
    version_id: first.id,
    version_name: first.name,
    resume_text: first.resume_text,
    file_name: 'same.pdf',
    document: String.raw`\x` + bytes.toString('hex'),
    checksum: createHash('sha256').update(bytes).digest('hex'),
  }
})

function serveBuild(path, res) {
  if (path === '/resumegpt') {
    const session = {
      user,
      access_token: 'example',
      refresh_token: 'example',
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    }
    const html = readFileSync('../frontend/dist/index.html', 'utf8')
    res.setHeader('Content-Type', 'text/html')
    return res.end(
      html.replace(
        '<head>',
        '<head><script>localStorage.setItem("sb-workspace-auth-token",' +
          JSON.stringify(JSON.stringify(session)) +
          ')</script>',
      ),
    )
  }
  res.setHeader(
    'Content-Type',
    { js: 'text/javascript', css: 'text/css' }[path.split('.').at(-1)] ?? 'image/svg+xml',
  )
  try {
    return res.end(readFileSync('../frontend/dist' + path))
  } catch {
    res.writeHead(404)
    return res.end()
  }
}

// Serve the built app on loopback. Only auth, PostgREST and extension API data are synthetic.
export function registerWorkspace(runPanel) {
  test('Native Chrome panel and local ResumeGPT preserve edits, evidence and exact submission identity', async () => {
    const fixture = await workspaceServer()
    try {
      await runPanel(fixture)
    } finally {
      fixture.close()
    }
  })
}

export async function workspaceServer() {
  const dir = mkdtempSync(join(tmpdir(), 'offerplus-fixture-'))
  const key = join(dir, 'key.pem')
  const cert = join(dir, 'cert.pem')
  execFileSync(
    '/usr/bin/openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=workspace.test',
      '-keyout',
      key,
      '-out',
      cert,
    ],
    { stdio: 'ignore' },
  )
  const fixture = { allow: true, lose: false, confirmations: [], writes: [], grants: 0 }
  const server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, async (req, res) => {
    if (req.headers.host === 'chromewebstore.google.com') return res.end('<title>Fixture</title>')
    const url = new URL(req.url, 'https://workspace.test')
    const path = url.pathname
    function json(data) {
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(data))
    }
    if (path === '/resumegpt' || /^\/(assets|icons)\/[a-z0-9._-]+$/i.test(path)) return serveBuild(path, res)
    const table = path.split('/').at(-1)
    if (table === 'user') return json(user)
    let raw = ''
    for await (const chunk of req) raw += chunk
    const body = raw && JSON.parse(raw)
    if (table === 'verify_chrome_panel') {
      fixture.grants++
      if (fixture.delay)
        await new Promise((resolve) => {
          fixture.resume = resolve
        })
      return json(
        fixture.allow &&
          body.p_owner === owner &&
          body.p_grant === grantId &&
          body.p_application === job.id &&
          body.p_saved === null &&
          body.p_redirect === fixture.callback,
      )
    }
    if (table === 'confirm_original_event') {
      const event = events.find((item) => item.id === body.p_event && item.checksum === body.p_checksum)
      assert.ok(event)
      fixture.confirmations = [{ ...link, event_id: event.id, confirmed_file_event: event.id }]
      if (fixture.lose) {
        res.writeHead(503)
        return res.end()
      }
      return json(event.id)
    }
    if (table === 'record_product_usage') {
      assert.deepEqual(body, { p_action: 'resumegpt.open' })
      return json(null)
    }
    if (req.method !== 'GET') fixture.writes.push(table)
    const rows =
      {
        career_libraries: [
          {
            revision: 1,
            content: {
              schema: 1,
              profiles: [],
              entries: [
                {
                  id: '1',
                  category: 'Projects',
                  organization: 'Sample lab',
                  source: 'Private demo cluster',
                  wording: 'Kubernetes',
                  skills: [],
                },
              ],
            },
          },
        ],
        profiles: [{ resume_text: 'Profile' }],
        applications: [job],
        application_resume_versions: [link],
        resume_versions: [first, second],
        resume_opportunities: [{ application_id: job.id, description: fixture.description }],
        resume_events: events,
        resume_confirmations: fixture.confirmations,
      }[table] ?? []
    const filtered = rows.filter((row) =>
      ['id', 'application_id'].every((key) => {
        const filter = url.searchParams.get(key)
        return !filter?.startsWith('eq.') || filter === 'eq.' + row[key]
      }),
    )
    return json(req.headers.accept?.includes('vnd.pgrst.object') ? filtered[0] : filtered)
  })
  rmSync(dir, { recursive: true })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  fixture.args = [
    '--ignore-certificate-errors',
    '--host-resolver-rules=MAP workspace.test:443 127.0.0.1:' +
      server.address().port +
      ',MAP chromewebstore.google.com:443 127.0.0.1:' +
      server.address().port +
      ',MAP * ~NOTFOUND',
  ]
  fixture.close = () => server.close()
  return fixture
}

//= openspec/changes/add-job-side-panel/specs/job-side-panel/spec.md#requirement-consented-workspace-return
//# The panel SHALL accept a summary only from the paired ResumeGPT tab after explicit consent and a fresh grant, owner and opportunity check.
export async function testWorkspace({
  context,
  worker,
  fixture,
  click,
  visible,
  text,
  size,
  screenshot,
  output,
  jobPage,
  session,
}) {
  const id = new URL(worker.url()).hostname
  fixture.callback = 'https://' + id + '.chromiumapp.org/offerplus'
  await worker.evaluate((grant) => {
    globalThis.grant = grant
  }, grantId)
  const next = context.waitForEvent('page')
  await click('Approve and open ResumeGPT')
  const page = await next
  page.setDefaultTimeout(10000)
  page.on('pageerror', (error) => {
    throw error
  })
  await page.waitForURL('https://workspace.test/resumegpt?applicationId=42&panel=' + id)
  const share = page.getByRole('button', { name: 'Share summary and return to job' })
  await share.waitFor()
  const versions = page.locator('#saved-resume-version')
  const description = page.locator('#job-description')
  assert.equal(await description.inputValue(), fixture.description)
  assert.equal(await versions.inputValue(), first.id)
  assert.equal(fixture.grants, 0)
  await visible('Back to job without sharing')
  await click('Back to job without sharing')
  await visible('Preview résumé')
  assert.equal(fixture.grants, 0)
  assert.doesNotMatch(await text(), /Working version|Confirmed sent file/)
  await click('Switch version')
  fixture.allow = false
  await share.click()
  await page.getByText(/Could not verify this job/).waitFor()
  assert.doesNotMatch(await text(), /Selected|Private sample/)
  fixture.allow = true
  fixture.delay = true
  await share.click()
  await new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      if (fixture.resume) {
        clearInterval(timer)
        resolve()
      }
    }, 30)
    setTimeout(() => {
      clearInterval(timer)
      reject(new Error('Missing pairing request'))
    }, 2500).unref()
  })
  await description.fill('Changed during request')
  fixture.delay = false
  fixture.resume()
  await page.waitForFunction(() => !document.body.innerText.includes('Checking the job and your account'))
  assert.doesNotMatch(await text(), /Selected|Studio · aaaaaaaa/)
  await share.click()
  await visible('Version aaaaaaaa')
  await click('Switch version')
  await page.waitForFunction(() => document.activeElement.id === 'saved-resume-version')
  //= openspec/changes/add-job-side-panel/specs/job-side-panel/spec.md#requirement-mounted-workspace
  //# The panel SHALL open preview, version choice and tailoring in the same mounted workspace without discarding draft text, RenderCV source or the exact version identity.
  const edited = 'Required:\nJava SQL Python\nPreferred:\nKubernetes'
  await description.fill(edited)
  await page.locator('#resume-text').fill('Unsaved draft')
  page.once('dialog', (dialog) => dialog.accept())
  await versions.selectOption(second.id)
  await page.getByRole('button', { name: /Restore unsaved draft/ }).click()
  assert.equal(await page.locator('#resume-text').inputValue(), 'Unsaved draft')
  page.once('dialog', (dialog) => dialog.accept())
  await versions.selectOption(second.id)
  await share.click()
  await visible('Version bbbbbbbb')
  await click('Preview résumé')
  await page.locator('#panel-preview[open]').waitFor()
  assert.equal(await page.locator('#panel-preview pre').last().textContent(), yaml)
  await share.click()
  await visible('Version bbbbbbbb')
  await click('Tailor in ResumeGPT')
  await page.waitForFunction(() => document.activeElement.id === 'job-description')
  assert.equal(await versions.inputValue(), second.id)
  assert.equal(await description.inputValue(), edited)
  await share.click()
  await visible('Keyword coverage · 50%')
  //= openspec/changes/add-job-side-panel/specs/job-side-panel/spec.md#requirement-supported-qualifications
  //# The panel SHALL label keyword coverage and group matched and missing requirements by qualification type with supporting evidence available privately in ResumeGPT.
  await visible('Preferred')
  await visible('Required')
  await visible('1 with library evidence')
  await click('Requirements and evidence')
  await page.locator('#panel-evidence[open]').waitFor()
  const area = page.getByRole('region', { name: 'Chrome side panel' })
  assert.match(await area.innerText(), /Matched — Java SQL/)
  assert.match(await area.innerText(), /Missing — Library · Sample lab · Private demo cluster/)
  await area.screenshot({ path: output + '/private-evidence.png' })
  await share.click()
  await visible('Review submission history')
  await click('Review submission history')
  const confirm = page.getByRole('button', { name: 'Confirm I submitted this file · same.pdf' }).nth(1)
  await confirm.waitFor()
  page.on('dialog', (dialog) => dialog.accept())
  fixture.lose = true
  await confirm.click()
  await page.getByText(/Could not verify the confirmed file/).waitFor()
  await page.getByText('Submitted file verified and confirmed.').waitFor({ state: 'detached' })
  fixture.lose = false
  await confirm.click()
  await page.getByText('Submitted file verified and confirmed.').waitFor()
  await page
    .locator('#resume-history')
    .locator('..')
    .screenshot({ path: output + '/private-history.png' })
  await share.click()
  await visible('Event 22222222')
  await visible('2026-01-02')
  for (const width of [320, 360, 400, 160, 180, 200]) {
    await size(width, 820)
    await screenshot('return-' + width)
  }
  await size(280, 820)
  await screenshot('panel-return')
  await size(160, 410)
  const details = (await text()).split('Linked to application')
  assert.ok(details[0].includes('Product') && details[0].includes('bbbbbbbb'))
  assert.ok(details[1].includes('Studio') && details[1].includes('aaaaaaaa'))
  assert.doesNotMatch(await text(), /same.pdf|Private sample|Kubernetes|headline/)
  assert.equal(await jobPage.locator('textarea').inputValue(), 'private sentinel')
  assert.deepEqual(fixture.writes, [])
  const stored = await worker.evaluate(async () => [
    await chrome.storage.session.get(null),
    await chrome.storage.local.get(null),
  ])
  assert.doesNotMatch(JSON.stringify(stored), /Product|sample|bbbbbbbb|same.pdf|R123|requirements/)
  await click('Inspect confirmed file')
  await page.waitForFunction(() => document.activeElement.id.startsWith('event-22222222'))
  assert.equal(await page.getByText(/Confirmed sent file · same.pdf · 2026-01-02/).count(), 1)
  assert.equal(await page.getByRole('button', { name: /Confirm I submitted this file/ }).count(), 1)
  await visible('Working version · Product')
  await screenshot('panel-workspace')
  await session('different')
  await visible('Click the OfferPlus icon')
  assert.doesNotMatch(await text(), /bbbbbbbb|Event 22222222|Product designer/)
}
