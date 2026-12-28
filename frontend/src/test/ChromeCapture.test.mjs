import { afterEach, expect, it } from 'vitest'
import '../../../extension/public/capture.js'
import { fixtures, schema } from '../../../extension/tests/listings.mjs'

const capture = () => globalThis.offerPlusCapture(false)
const navigate = url => window.happyDOM.setURL(url)

afterEach(() => {
  delete document[Symbol.for('offerplus.rendered')]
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
