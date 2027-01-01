import { fixtures, schema } from './listings.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Window } from 'happy-dom'

const extract = new Function('location', 'document', 'review',
  readFileSync('public/capture.js', 'utf8') + '\nreturn offerPlusCapture(review)')
function capture(url, html, review = false) {
  const window = new Window({ url, settings: { disableJavaScriptEvaluation: true } })
  window.document.body.innerHTML = html
  const job = extract(window.location, window.document, review)
  window.close()
  return job
}
//= openspec/changes/add-chrome-extension/specs/chrome-extension/spec.md#requirement-listing-identity
//# The extension SHALL associate the preview and checks with the currently selected posting and allow correction before saving.
for (const [provider, url, html] of fixtures)
  test(provider + ' complete and ambiguous listings', () => {
    const job = capture(url, html)
    assert.deepEqual(
      [job.title, job.company, job.platform, job.externalId],
      ['Dev', 'Example', provider, '123'],
    )
    assert.doesNotMatch(job.link, /utm_|gh_src|trk=|\/apply/)
    const incomplete = capture(url, provider === 'JobPosting' ? html + schema({ title: 'Different' }) : '')
    assert.equal(incomplete.title, '')
    assert.equal(incomplete.company, '')
  })
test('sponsorship and minimization', () => {
  const url = 'https://example.test/jobs?id=1&token=secret#private'
  for (const [wording, expected] of [
    ['We offer visa sponsorship', 'Explicit support'],
    ['We do not offer visa sponsorship', 'Denied'],
    ['Hybrid', 'Not stated'],
  ]) {
    const job = capture(url, schema({ description: wording + ' secret' }) + '<input value="secret">')
    assert.equal(job.sponsorship, expected)
    assert.equal(job.link, 'https://example.test/jobs?id=1')
    assert.doesNotMatch(JSON.stringify(job), /secret|private/)
  }
})

test('preserve distinct generic job codes and schema identifiers without leaking tokens', () => {
  for (const field of ['jobCode', 'customKey']) {
    const first = capture(
      'https://example.test/job?' + field + '=a&token=a',
      schema({ identifier: { value: 'a' } }),
    )
    const second = capture(
      'https://example.test/job?' + field + '=b&token=b',
      schema({ identifier: { value: 'b' } }),
    )
    assert.notEqual(first.link, second.link)
    assert.equal(first.link, 'https://example.test/job?' + field + '=a')
    assert.equal(second.link, 'https://example.test/job?' + field + '=b')
  }
})

test('sponsorship tolerates malformed markup and honors an explicit denial', () => {
  const url = 'https://example.test/job'
  for (const [description, expected] of [
    ['<p>We provide <b>H-1B</b> sponsorship.</p>', 'Explicit support'],
    ['Visa sponsorship is available elsewhere. We cannot sponsor this role.', 'Denied'],
    ['We are unable to offer immigration sponsorship.', 'Denied'],
    ['Sponsorship is unavailable.', 'Denied'],
    ['<'.repeat(60000) + ' Hybrid role', 'Not stated'],
  ]) {
    assert.equal(capture(url, schema({ description })).sponsorship, expected)
  }
})

test('canonical links discard adjacent secrets and preserve selected posting identifiers', () => {
  const url = 'https://example.test/job?email=1&token=2&session=3&slot=4&slot=5&id=6#apply'
  const job = capture(url, schema({ identifier: { value: '4' } }))
  assert.equal(job.link, 'https://example.test/job?id=6&slot=4')
  const linkedIn = capture('https://www.linkedin.com/jobs/view/software-engineer-1234/', '')
  assert.equal(linkedIn.link, 'https://www.linkedin.com/jobs/view/1234')
})

const greenhouse = 'https://job-boards.greenhouse.io/example/jobs/123'
const greenhousePage = (heading, label) =>
  `<title>Job Application for ${label}</title><div class="job__title"><h1>${heading}</h1></div>`

test('Greenhouse fills a missing employer from the matching application title', () => {
  const html = greenhousePage('Associate AI Software Engineer', 'Associate AI Software Engineer  at Evio')
  assert.equal(capture(greenhouse, html).company, 'Evio')
  const embedded = 'https://boards.greenhouse.io/embed/job_app?gh_jid=123'
  const role = 'Engineer at Scale (US)'
  assert.equal(capture(embedded, greenhousePage(role, role + ' at R&D at Work')).company, 'R&D at Work')
})

test('Greenhouse keeps direct employer evidence and leaves conflicts for manual review', () => {
  const html = greenhousePage('Dev', 'Dev at Old Company')
  const company = '<span class="job__company">at Example</span>'
  assert.equal(capture(greenhouse, html + company).company, 'Example')
  assert.equal(capture(greenhouse, html + schema()).company, 'Example')
  assert.equal(capture(greenhouse, html + company + schema({ hiringOrganization: { name: 'Other' } })).company, '')
})

test('Greenhouse rejects stale or incomplete titles and pages without a posting ID', () => {
  for (const html of [
    greenhousePage('Dev', 'Dev Lead at Example'),
    greenhousePage('', 'Dev at Example'),
    greenhousePage('Dev', 'Dev at '),
    greenhousePage('Dev', 'Dev at ' + 'x'.repeat(301)),
    '<title>Dev at Example</title><h1>Dev</h1>',
  ]) assert.equal(capture(greenhouse, html).company, '')
  const page = greenhousePage('Dev', 'Dev at Example')
  assert.equal(capture('https://job-boards.greenhouse.io/example', page).company, '')
  assert.equal(capture('https://example.test/jobs/123', page).company, '')
})

const results = 'https://www.linkedin.com/jobs/search-results/?currentJobId=123&keywords=Backend&trackingId=private'
const split = `<title>Engineer | Example | LinkedIn</title>
  <div data-testid="lazy-column">
    <a href="/jobs/view/123/">Engineer</a>
    <div><h2>About the job</h2></div><div><span>We offer visa sponsorship.</span></div>
    <p>Private connections</p>
  </div>`
test('LinkedIn reads only the selected job section for local review and sponsorship', () => {
  const other = split.replace('/123/', '/999/').replace('We offer', 'No')
  const job = capture(results, other + split)
  assert.equal(job.sponsorship, 'Explicit support')
  assert.doesNotMatch(JSON.stringify(job), /visa sponsorship|Private connections/)
  assert.equal(capture(results, other + split, true), 'We offer visa sponsorship.')
})
test('LinkedIn ignores stale, ambiguous and editable sections', () => {
  for (const html of [split.replace('/123/', '/456/'), split + split, split.replace('<span>', '<span><input>')]) {
    assert.equal(capture(results, html, true), '')
    assert.equal(capture(results, html).sponsorship, 'Not stated')
  }
})

test('Workday review is bounded and separate from the preview', () => {
  const url = 'https://example.wd5.myworkdayjobs.com/en-US/Jobs/job/Dev_JR123'
  const html = '<div data-automation-id="jobPostingDescription">' + 'x'.repeat(21000) + '</div>'
  assert.equal(capture(url, html, true), 'x'.repeat(20000))
  assert.doesNotMatch(JSON.stringify(capture(url, html)), /xxxxx/)
})

test('Workday uses the careers brand only for a corroborated company code', () => {
  const url = 'https://example.wd5.myworkdayjobs.com/en-US/Jobs/job/Dev_JR123'
  const header = '<div data-automation-id="headerTitle"><h1>CAREERS AT NVIDIA</h1></div>'
  const page = (name) => header + schema({ hiringOrganization: { name } })
  assert.equal(capture(url, page('2100 NVIDIA USA')).company, 'NVIDIA')
  for (const name of ['2100 Other USA', '2100 NVIDIA Labs', '3M', 'NVIDIA Corporation']) {
    assert.equal(capture(url, page(name)).company, name)
  }
  assert.equal(capture(url, page('2100 NVIDIA USA') + '<p data-automation-id="companyName">Other</p>').company, '')
})

test('Lever logo and structured employer agree on application pages', () => {
  const url = 'https://jobs.lever.co/example/123/apply'
  const html = '<div class="main-header-logo"><img alt="Example logo"></div><div class="posting-description">Public role</div>' + schema()
  assert.equal(capture(url, html).company, 'Example')
  assert.equal(capture(url, html, true), 'Public role')
  assert.equal(capture(url, html).link, 'https://jobs.lever.co/example/123')
})
const tabTitle = '<title>(4) Engineer (Full Stack or Back End) | Example Inc | LinkedIn</title>'
test('LinkedIn split view uses the job-specific tab title without reading neighboring cards', () => {
  const job = capture(results, tabTitle + '<h1>Backend jobs</h1><a href="/jobs/view/456/">Other job</a>')
  assert.equal(job.title, 'Engineer (Full Stack or Back End)')
  assert.equal(job.company, 'Example Inc')
  assert.equal(job.externalId, '123')
  assert.equal(job.link, 'https://www.linkedin.com/jobs/view/123')
})

test('LinkedIn fills a missing field only when the visible detail agrees with the tab', () => {
  const heading = '<h1 class="top-card-layout__title">Engineer (Full Stack or Back End)</h1>'
  assert.equal(capture(results, tabTitle + heading).company, 'Example Inc')
  const changed = capture(results, tabTitle + heading.replace('Engineer', 'Designer'))
  assert.equal(changed.title, 'Designer (Full Stack or Back End)')
  assert.equal(changed.company, '')
})

test('LinkedIn ignores stale, ambiguous and generic page titles', () => {
  for (const title of ['Backend jobs | LinkedIn', 'Jobs | Example | LinkedIn', 'Dev | A | B | LinkedIn']) {
    const job = capture(results, '<title>' + title + '</title>')
    assert.equal(job.title, '')
    assert.equal(job.company, '')
  }
  assert.equal(capture('https://www.linkedin.com/jobs/search-results/', tabTitle).company, '')
  assert.equal(capture('https://example.test/jobs/view/123', tabTitle).company, '')
  const job = capture(results, tabTitle + schema({ title: 'Different' }))
  assert.equal(job.title, 'Different')
  assert.equal(job.company, 'Example')
})

test('application steps retain the public requisition and skip form and editable content', () => {
  const listing = 'https://example.wd1.myworkdayjobs.com/en-US/job/NY/Designer_R123'
  const html = '<h1 data-automation-id="jobPostingHeader">Designer</h1>' +
    '<div data-automation-id="jobPostingDescription"><form><textarea>Private answer</textarea></form></div>'
  const step = listing + '/apply/autofillWithResume?token=private'
  assert.equal(capture(step, html).link, listing)
  assert.equal(capture(step, html).externalId, 'R123')
  assert.equal(capture(step, html, true), '')
  const greenhouse = 'https://job-boards.greenhouse.io/example/jobs/123'
  assert.equal(capture(greenhouse + '/apply/details?token=private', '').link, greenhouse)
  assert.equal(capture('https://example.test/apply/private', html), null)
  assert.equal(capture('https://example.test/job?id=alice%40example.test', schema()).link, 'https://example.test/job')
  assert.equal(capture('https://example.test/jobs/1', '<main><div id="content" contenteditable>private</div></main>', true), '')
  assert.equal(capture('https://jobs.lever.co/example/123/apply', '<form><section class="posting-description">private</section></form>', true), '')
})

test('Workday listing to apply transition keeps matching job details when form omits job data', () => {
  const listing = 'https://example.wd1.myworkdayjobs.com/en-US/Careers/job/NY/Designer_R123'
  const listingHtml =
    '<h1 data-automation-id="jobPostingHeader">Designer</h1>' +
    '<p data-automation-id="companyName">Example</p>' +
    schema({ title: 'Designer', hiringOrganization: { name: 'Example' }, identifier: { value: 'R123' } })
  const window = new Window({ url: listing, settings: { disableJavaScriptEvaluation: true } })
  try {
    window.document.body.innerHTML = listingHtml
    const initial = extract(window.location, window.document, false)
    assert.deepEqual(
      [initial.title, initial.company, initial.externalId, initial.link, initial.waiting],
      ['Designer', 'Example', 'R123', listing, undefined],
    )

    // SPA navigation to first apply step with job data removed
    window.history.pushState({}, '', listing + '/apply/autofillWithResume')
    window.document.body.innerHTML = '<form data-automation-id="applicationForm"><input data-automation-id="email"></form>'
    const step1 = extract(window.location, window.document, false)
    assert.equal(step1.waiting, undefined)
    assert.deepEqual(
      [step1.title, step1.company, step1.externalId, step1.link, step1.platform],
      ['Designer', 'Example', 'R123', listing, 'Workday'],
    )

    // Later apply step with job data still absent
    window.history.pushState({}, '', listing + '/apply/myExperience')
    const step2 = extract(window.location, window.document, false)
    assert.equal(step2.waiting, undefined)
    assert.deepEqual(
      [step2.title, step2.company, step2.externalId, step2.link],
      ['Designer', 'Example', 'R123', listing],
    )

    // Back to listing with original DOM restored
    window.history.pushState({}, '', listing)
    window.document.body.innerHTML = listingHtml
    const back = extract(window.location, window.document, false)
    assert.equal(back.waiting, undefined)
    assert.deepEqual(
      [back.title, back.company, back.externalId, back.link],
      ['Designer', 'Example', 'R123', listing],
    )

    // Different requisition on apply step must NOT carry the old job across
    const other = 'https://example.wd1.myworkdayjobs.com/en-US/Careers/job/NY/Manager_R456'
    window.history.pushState({}, '', other + '/apply/autofillWithResume')
    window.document.body.innerHTML = '<form data-automation-id="applicationForm"><input data-automation-id="email"></form>'
    const switched = extract(window.location, window.document, false)
    assert.equal(switched.waiting, true)
    assert.equal(switched.title, '')
    assert.equal(switched.company, '')
    assert.equal(switched.externalId, '')
    assert.equal(switched.formRequisition, 'R456')
    assert.equal(switched.platform, 'Workday')

    // Partial conflicting title on same requisition must NOT silently keep the old job
    window.history.pushState({}, '', listing + '/apply/autofillWithResume')
    window.document.body.innerHTML = '<h1 data-automation-id="jobPostingHeader">Different Role</h1>'
    const conflict = extract(window.location, window.document, false)
    assert.equal(conflict.waiting, true)
    assert.equal(conflict.title, '')
    assert.equal(conflict.company, '')
    assert.equal(conflict.formRequisition, undefined)
  } finally {
    window.close()
  }
})

//= openspec/changes/unify-chrome-panel/specs/panel-session/spec.md#requirement-coherent-posting
//# The extension SHALL reject partial listing transitions and verify the current account bookmark against the reviewed posting before reporting a history match or recording an application.
test('only missing Workday evidence permits recovery, never a contradictory employer or ID', () => {
  const listing = 'https://example.wd1.myworkdayjobs.com/Careers/job/Dev_R123'
  const window = new Window({ url: listing + '/', settings: { disableJavaScriptEvaluation: true } })
  try {
    const read = (html) => {
      window.document.body.innerHTML = html
      return extract(window.location, window.document, false)
    }
    const initial = read(schema({ identifier: 'R123' }))
    window.history.pushState({}, '', listing + '/apply')
    assert.deepEqual(read(''), initial)
    const missing = read(schema({ identifier: { value: '' } }))
    assert.equal(missing.waiting, true)
    assert.equal(missing.externalId, '')
    assert.equal(missing.formRequisition, 'R123')
    for (const conflict of [
      schema({ identifier: 'R456' }),
      schema({ identifier: 'R123', hiringOrganization: { name: 'Different' } }),
      '<div data-automation-id="companyName">Other</div>',
      schema({ identifier: 'R123' }) + schema({ identifier: 'R456' }),
    ]) {
      const result = read(conflict)
      assert.equal(result.waiting, true)
      assert.deepEqual([result.title, result.company, result.externalId], ['', '', ''])
      assert.equal(result.formRequisition, undefined)
    }
  } finally {
    window.close()
  }
})

test('Workday apply step opened directly without prior listing returns blank title and employer', () => {
  const listing = 'https://example.wd1.myworkdayjobs.com/en-US/Careers/job/NY/Designer_R123'
  const direct = capture(
    listing + '/apply/autofillWithResume',
    '<form data-automation-id="applicationForm"><input data-automation-id="email"></form>',
  )
  assert.equal(direct.waiting, undefined)
  assert.deepEqual(
    [direct.title, direct.company, direct.externalId, direct.link, direct.platform],
    ['', '', 'R123', listing, 'Workday'],
  )
})
