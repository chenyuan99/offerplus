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
    document.body.innerHTML = markup.replaceAll('123', '456').replaceAll('Dev', 'Designer')
    expect(capture()).toMatchObject({ title: 'Designer', externalId: '456' })
  })
}

it('waits through partial renders, then observes a same-URL switch and a new requisition for the same role', () => {
  const show = (id, title) => {
    document.body.innerHTML = schema({ identifier: { value: id }, title })
    return capture()
  }
  navigate('https://oak.test/J104')
  expect(show('J104', 'Analyst').externalId).toBe('J104')
  navigate('https://oak.test/J105')
  expect(show('J104', 'Analyst').waiting).toBe(true)
  expect(show('J104', 'Accountant').waiting).toBe(true)
  expect(show('J105', 'Accountant').title).toBe('Accountant')
  expect(show('J106', 'Designer').externalId).toBe('J106')
  navigate('https://oak.test/J107')
  expect(show('J107', 'Designer').title).toBe('Designer')
})
