import { afterEach, expect, it } from 'vitest'
import '../../../extension/public/capture.js'
import { fixtures, schema } from '../../../extension/tests/listings.mjs'

const capture = () => globalThis.offerPlusCapture(false)
const navigate = url => window.happyDOM.setURL(url)

afterEach(() => {
  delete document[Symbol.for('offerplus.rendered')]
  delete document[Symbol.for('offerplus.linkedin.tab')]
  document.title = ''
  document.body.replaceChildren()
  navigate('http://localhost/')
})

for (const [site, link, markup] of fixtures) {
  it('requires fresh ' + site + ' content after navigation', () => {
    navigate(link)
    document.body.innerHTML = markup
    expect(capture()).toMatchObject({ title: 'Dev', company: 'Example', externalId: '123' })
    navigate(link.replace('123', '456'))
    const waiting = { waiting: true, title: '', company: '', externalId: '' }
    expect(capture()).toMatchObject(waiting)
    document.body.replaceChildren()
    expect(capture()).toMatchObject(waiting)
    document.body.innerHTML = markup.replaceAll('123', '456').replaceAll('Dev', 'Designer').replaceAll('Example', 'New Employer')
    expect(capture()).toMatchObject({ title: 'Designer', externalId: '456' })
  })
}

//= openspec/changes/unify-chrome-panel/specs/panel-session/spec.md#requirement-coherent-posting
//# The extension SHALL reject partial listing transitions and verify the current account bookmark against the reviewed posting before reporting a history match or recording an application.
it('retains the last coherent posting across ID-first, details-first and URL-last renders', () => {
  const show = (id, title, name, heading = title) => {
    document.body.innerHTML = '<h1>' + heading + '</h1>' + schema({ identifier: { value: id }, title, hiringOrganization: { name } })
    return capture()
  }
  navigate('https://oak.test/J104')
  expect(show('J104', 'Analyst', 'Oak').externalId).toBe('J104')
  expect(show('J104', 'Accountant', 'Elm').waiting).toBe(true)
  expect(show('J105', 'Accountant', 'Elm').waiting).toBe(true)
  navigate('https://oak.test/J105')
  expect(show('J104', 'Accountant', 'Elm').waiting).toBe(true)
  expect(show('J105', 'Analyst', 'Oak').waiting).toBe(true)
  expect(show('J105', 'Analyst', 'Elm').waiting).toBe(true)
  expect(show('J105', 'Accountant', 'Oak').waiting).toBe(true)
  expect(show('J105', 'Accountant', 'Elm', 'Analyst').waiting).toBe(true)
  expect(show('J105', 'Accountant', 'Elm').title).toBe('Accountant')
  expect(show('J106', 'Accountant', 'Elm').waiting).toBe(true)
  expect(show('J106', 'Designer', 'Pine').waiting).toBe(true)
  navigate('https://oak.test/J106/')
  expect(show('J106', 'Designer', 'Pine').title).toBe('Designer')
})

it.each(['/J105', '/J1060', '/jobs?id=J105', '/jobs?id=J105&job=J106', '/jobs#J106'])(
  'blocks a mismatched requisition on first capture at %s', (path) => {
    navigate('https://oak.test' + path)
    document.body.innerHTML = schema({ identifier: 'J106' })
    expect(capture().waiting).toBe(true)
  },
)

it('waits for the matching visible employer byline after structured details settle', () => {
  navigate('https://oak.test/J104')
  document.body.innerHTML = '<h1>Dev</h1><p>Example</p>' + schema({ identifier: 'J104' })
  expect(capture().company).toBe('Example')
  navigate('https://oak.test/J105')
  document.body.innerHTML = '<h1>Lead</h1><p>Example</p>' +
    schema({ identifier: 'J105', title: 'Lead', hiringOrganization: { name: 'Elm' } })
  expect(capture().waiting).toBe(true)
  document.querySelector('p').textContent = 'Elm'
  expect(capture().company).toBe('Elm')
})

it('does not carry a stale LinkedIn tab or editable details into another listing', () => {
  const visit = id => navigate('https://www.linkedin.com/jobs/search/?currentJobId=' + id)
  const pane = (id, content) => '<div data-testid="lazy-column"><a href="/jobs/view/' + id + '/">View</a>' +
    '<div><h2>About the job</h2></div><div><span>' + content + '</span></div></div>'
  visit(12)
  document.title = '(3) Analyst | Atlas | LinkedIn'
  document.body.innerHTML = pane(12, 'We offer visa sponsorship.') + pane(13, 'No sponsorship')
  expect(capture()).toMatchObject({ title: 'Analyst', company: 'Atlas', sponsorship: 'Explicit support' })
  expect(globalThis.offerPlusCapture(true)).toBe('We offer visa sponsorship.')
  visit(13)
  expect(capture()).toMatchObject({ waiting: true, title: '', company: '' })
  document.title = 'Developer | North | LinkedIn'
  expect(capture()).toMatchObject({ title: 'Developer', company: 'North', sponsorship: 'Denied' })
  document.body.innerHTML = pane(13, '<textarea>private</textarea>')
  expect(globalThis.offerPlusCapture(true)).toBe('')
  document.body.innerHTML = pane(13, 'One') + pane(13, 'Two')
  expect(globalThis.offerPlusCapture(true)).toBe('')
})

it('distinguishes a missing Workday heading from changed requisitions and employers', () => {
  const link = 'https://sample.wd5.myworkdayjobs.com/Careers/job/Dev_R42'
  navigate(link + '/')
  document.body.innerHTML = schema({ identifier: 'R42' })
  const listing = capture()
  navigate(link + '/apply/myInformation')
  document.body.replaceChildren()
  expect(capture()).toEqual(listing)
  document.body.innerHTML = schema({ identifier: '' })
  expect(capture()).toMatchObject({ waiting: true, externalId: '', formRequisition: 'R42' })
  for (const change of [
    { identifier: 'R43' },
    { identifier: 'R42', hiringOrganization: { name: 'Another employer' } },
  ]) {
    document.body.innerHTML = schema(change)
    const result = capture()
    expect(result).toMatchObject({ waiting: true, externalId: '', title: '', company: '' })
    expect(result).not.toHaveProperty('formRequisition')
  }
  document.body.replaceChildren()
  navigate(link + '/apply?requisitionId=R43')
  expect(capture()).not.toHaveProperty('formRequisition')
  navigate(link.replace('R42', 'R43') + '/apply')
  expect(capture()).toMatchObject({ waiting: true, externalId: '', formRequisition: 'R43' })
})

it('limits Workday review to public text and removes the application step and private query', () => {
  const link = 'https://example.wd5.myworkdayjobs.com/en-US/Jobs/job/Analyst_R123'
  navigate(link + '/apply/autofill?session=private')
  document.body.innerHTML = '<div data-automation-id="headerTitle"><h1>Careers at Atlas</h1></div>' +
    '<div data-automation-id="companyName">2100 Atlas USA</div>' +
    '<h1 data-automation-id="jobPostingHeader">Analyst</h1>' +
    '<div data-automation-id="jobPostingDescription">' + 'x'.repeat(21000) + '</div>'
  expect(capture()).toMatchObject({ link, company: 'Atlas', externalId: 'R123' })
  expect(globalThis.offerPlusCapture(true)).toHaveLength(20000)
  document.querySelector('[data-automation-id="jobPostingDescription"]').innerHTML = '<form>private</form>'
  expect(globalThis.offerPlusCapture(true)).toBe('')
})

it('recognizes a Greenhouse title containing “at” without saving the application URL', () => {
  const link = 'https://job-boards.greenhouse.io/atlas/jobs/123'
  navigate(link + '/apply/details?token=private')
  document.body.innerHTML = '<h1>Engineer at Scale</h1><main><div id="content">Job description</div></main>'
  document.title = 'Job Application for Engineer at Scale at Atlas'
  expect(capture()).toMatchObject({ link, title: 'Engineer at Scale', company: 'Atlas' })
  expect(globalThis.offerPlusCapture(true)).toBe('Job description')
})

it('ignores malformed schema and strips private fields even when they match a posting identifier', () => {
  navigate('https://example.test/job?token=r1&code=r1&jobCode=r1&email=a%40b.test#private')
  document.body.innerHTML = '<script type="application/ld+json">{</script><form>' + schema() + '</form>' +
    schema({ identifier: { value: 'r1' }, description: 'We offer sponsorship. No visa sponsorship available.' })
  expect(capture()).toMatchObject({ link: 'https://example.test/job?jobCode=r1', sponsorship: 'Denied' })
})

it.each(['http://example.test/job', 'https://example.test/invite/example', 'https://example.test/profile'])(
  'does not bookmark an unsafe destination %s', url => {
    navigate(url)
    document.body.innerHTML = schema()
    expect(capture()).toBeNull()
  },
)

const workday = 'https://sample.wd5.myworkdayjobs.com/Careers/job/Dev_R42'
const heading = '<h1 data-automation-id="jobPostingHeader">Dev</h1>'
const employer = '<div data-automation-id="companyName">Example</div>'
const partial = employer + schema({ title: '', identifier: { value: '' } })

//= openspec/changes/harden-chrome-autofill/specs/chrome-application-context/spec.md#requirement-incomplete-workday-evidence
//# The panel SHALL offer local confirmation for consistent incomplete Workday forms within the original five seconds without treating a URL hint as a verified listing.
it.each(['direct', 'switch'])('keeps only current, consistent Workday clues on %s and retry', (path) => {
  if (path === 'switch') {
    navigate(workday)
    document.body.innerHTML = heading + employer
    expect(capture().externalId).toBe('R42')
  }
  const id = path === 'direct' ? 'R42' : 'R43'
  navigate(workday.replace('R42', id) + '/apply')
  document.body.innerHTML = partial
  for (let attempt = 0; attempt < 2; attempt++) {
    expect(capture()).toMatchObject({
      waiting: true, formRequisition: id, externalId: '', title: '', company: 'Example',
    })
  }
})

//= openspec/changes/harden-chrome-autofill/specs/chrome-application-context/spec.md#requirement-conflicting-workday-evidence
//# The extension SHALL block recovery and filling whenever a public Workday label or structured posting destination contradicts the current job.
it.each([
  employer.replace('Example', 'Other'),
  heading.replace('Dev', 'Another role'),
  schema({ url: workday.replace('/Careers/', '/Other/') }),
  schema({ url: workday.replace('R42', 'R43') }),
  schema({ url: workday.replace('sample.', 'another.') }),
  schema({ url: workday + '?requisitionId=R43' }),
])('rejects secondary Workday evidence at listing and application capture %s', (conflict) => {
  for (const suffix of ['', '/apply']) {
    navigate(workday + suffix)
    document.body.innerHTML = heading + employer + schema({ url: workday })
    expect(capture().externalId).toBe('R42')
    document.body.innerHTML = heading + employer + conflict
    const result = capture()
    expect(result).toMatchObject({ waiting: true, title: '', company: '', externalId: '' })
    expect(result).not.toHaveProperty('formRequisition')
  }
})

it('requires the newly rendered requisition and role before accepting another job at the same employer', () => {
  navigate(workday)
  document.body.innerHTML = schema({ identifier: 'R42' })
  expect(capture().externalId).toBe('R42')
  navigate(workday.replace('R42', 'R43'))
  expect(capture().waiting).toBe(true)
  document.body.innerHTML = schema({ identifier: 'R43' })
  expect(capture().waiting).toBe(true)
  document.body.innerHTML = schema({ identifier: 'R43', title: 'Designer' })
  expect(capture()).toMatchObject({ title: 'Designer', company: 'Example', externalId: 'R43' })
})

it('rejects an application careers header that conflicts with the listing', () => {
  navigate(workday)
  document.body.innerHTML = heading + employer
  expect(capture().company).toBe('Example')
  navigate(workday + '/apply')
  document.body.innerHTML = '<div data-automation-id="headerTitle"><h1>Careers at Other</h1></div>'
  expect(capture().waiting).toBe(true)
  expect(capture()).not.toHaveProperty('formRequisition')
})
