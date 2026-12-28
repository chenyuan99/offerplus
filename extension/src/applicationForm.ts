import type { Listing } from './contracts'

export type Field = { source?: string; label: string; existing?: boolean; reason?: string }
export type Answer = { index: number; value: string; replace: boolean }
type Request = { token: string; listing: Listing; expires: number; answers?: Answer[] }
declare function offerPlusCapture(review: boolean): Listing

// Chrome serializes this function. Keep all runtime dependencies inside it except
// capture.js, already loaded in this document's isolated world by the listing check.
export function applicationForm(request?: Request): Field[] | Promise<string[] | null> | null {
  if (!request) return null
  const { token, listing, answers, expires } = request
  const { platform } = listing
  const slot = Symbol.for('offerplus.application')
  type Review = { token: string; apply: (items: Answer[]) => Promise<string[] | null>; clear: () => void }
  const page = document as Document & { [slot]: Review | undefined }
  const previous = page[slot]
  previous?.clear()
  if (answers) return previous?.token === token ? previous.apply(answers) : null

  const selectors: Record<string, string> = {
    Workday:
      'form[data-automation-id="applicationForm"], [data-automation-id="applicationForm"] form, [data-automation-id="applyFlowPage"] form',
    Lever: 'form#application-form',
    Greenhouse: 'form#application_form, form#application-form',
  }
  if (!Object.hasOwn(selectors, platform) || !listing.externalId || window !== window.top) return null
  const forms = () => document.querySelectorAll<HTMLFormElement>(selectors[platform])
  const form = forms()[0]
  const href = location.href
  function sameListing() {
    const live = offerPlusCapture(false)
    return live && Object.entries(listing).every(([key, value]) => live[key as keyof Listing] === value)
  }
  function authentication() {
    const accountInput = Array.from(form.querySelectorAll('input')).some(
      (input) => input.type === 'password' || /password|username|one-time-code/i.test(input.autocomplete),
    )
    const accountStep = /sign[ -]?(?:in|up)|log[ -]?in|register|create[ -]?(?:an? )?account/i
    return accountInput || accountStep.test([form.action, form.name, form.innerText].join(' '))
  }
  function current() {
    return (
      Date.now() < expires &&
      location.href === href &&
      document.visibilityState === 'visible' &&
      sameListing() &&
      forms().length === 1 &&
      forms()[0] === form &&
      !authentication()
    )
  }
  if (!form || !current()) return null

  type Mapping = [string, string, string?]
  const common: Record<string, Mapping> = {
    email: ['contactData.email', 'Email', 'email address'],
    phone: ['contactData.phoneNumber', 'Phone', 'phone number'],
    linkedin: ['linkedin', 'LinkedIn', 'linkedin profile'],
    github: ['github', 'GitHub', 'github url'],
    website: ['website', 'Website', 'portfolio'],
  }
  const names: Record<string, Mapping> = {
    first_name: ['nameData.firstName', 'First name', 'given name'],
    last_name: ['nameData.lastName', 'Last name', 'family name'],
  }
  const direct: Record<string, Record<string, Mapping>> = {
    Workday: {
      ...common,
      legalNameSection_firstName: names.first_name,
      legalNameSection_lastName: names.last_name,
      'phone-number': common.phone,
    },
    Greenhouse: { ...common, ...names },
    Lever: {
      name: ['fullName', 'Full name', 'name'],
      email: common.email,
      phone: common.phone,
      'urls[LinkedIn]': common.linkedin,
      'urls[GitHub]': common.github,
      'urls[Portfolio]': common.website,
    },
  }
  function repeated(group: string, index: number, key: string): Mapping | undefined {
    const work = group === 'jobData'
    const parts: Record<string, Mapping> = work
      ? {
          company: ['company', 'Company', 'employer'],
          jobTitle: ['jobTitle', 'Job title', 'title'],
        }
      : {
          school: ['school', 'School', 'school or university'],
          degree: ['degree', 'Degree'],
          fieldOfStudy: ['fieldOfStudy', 'Field of study', 'discipline'],
        }
    if (!Object.hasOwn(parts, key) || index < 0 || index >= 50) return
    const [field, label, alias] = parts[key]
    return [group + '.' + index + '.' + field, label, alias]
  }
  function workday(node: HTMLInputElement): Mapping | undefined {
    const id = node.dataset.automationId ?? ''
    const group = node.closest('[data-automation-id^="workExperience-"],[data-automation-id^="education-"]')
    if (group) {
      const row = /^(workExperience|education)-(\d+)$/.exec(group.getAttribute('data-automation-id') ?? '')
      if (row) return repeated(row[1] === 'education' ? 'educationData' : 'jobData', Number(row[2]) - 1, id)
      return
    }
    return Object.hasOwn(direct.Workday, id) ? direct.Workday[id] : undefined
  }
  function greenhouse(key: string): Mapping | undefined {
    const indexed = /^(school|discipline|degree)--(\d+)$/.exec(key)
    if (indexed) {
      if (!form.querySelector('[id="' + indexed[1] + '--0"], [name="' + indexed[1] + '--0"]')) return
      const field = indexed[1] === 'discipline' ? 'fieldOfStudy' : indexed[1]
      return repeated('educationData', Number(indexed[2]), field)
    }
    const row = /^job_application\[(employments|educations)_attributes\]\[(\d+)\]\[(\w+)\]$/.exec(key)
    const aliases: Record<string, string> = {
      company_name: 'company',
      title: 'jobTitle',
      school_name: 'school',
    }
    if (row)
      return repeated(
        row[1] === 'educations' ? 'educationData' : 'jobData',
        Number(row[2]),
        aliases[row[3]] ?? row[3],
      )
    return Object.hasOwn(direct.Greenhouse, key) ? direct.Greenhouse[key] : undefined
  }
  function match(node: HTMLInputElement): Mapping | undefined {
    if (platform === 'Workday') return workday(node)
    const key = node.name || node.id
    if (platform === 'Greenhouse') return greenhouse(key)
    const map = direct[platform]
    return Object.hasOwn(map, key) ? map[key] : undefined
  }
  function labels(node: HTMLInputElement) {
    return [node.getAttribute('aria-label'), ...Array.from(node.labels ?? [], (label) => label.textContent)]
      .filter(Boolean)
      .map((label) => label!.replace(/[*✱:]/g, '').trim().toLowerCase())
  }
  function compatible(type: string, source: string) {
    if (type === 'email') return source === 'contactData.email'
    if (type === 'tel') return source === 'contactData.phoneNumber'
    return ['linkedin', 'github', 'website'].includes(source)
  }
  function protectedSection(node: Element) {
    const container = node.closest('section, fieldset, [role=group]')
    const heading = container?.querySelector('legend,h1,h2,h3,h4,[role=heading]')
    const preceding = Array.from(form.querySelectorAll('h1,h2,h3,h4,[role=heading]'))
      .filter((item) => item.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)
      .at(-1)
    const context = [
      container?.getAttribute('aria-label'),
      heading?.textContent,
      preceding?.textContent,
      node.getAttribute('placeholder'),
    ].join(' ')
    const manual = [
      'signature',
      'attest',
      'certify',
      'consent',
      'self-identif',
      'self identif',
      'demographic',
      'disabilit',
      'veteran',
      'equal opportunity',
      'eeo',
      'work authori',
      'sponsor',
      'ethnicity',
      'reference',
      'emergency contact',
      'gender',
      'race',
      'sexual orientation',
      'citizen',
      'legal disclosure',
      'privacy',
      'acknowledg',
    ]
    return manual.some((word) => context.toLowerCase().includes(word))
  }
  function manualLabel(node: Element, index: number) {
    const ordinal = 'Field ' + (index + 1)
    if (!(node instanceof HTMLInputElement)) return ordinal + ' · ' + node.localName
    // Give familiar controls a name without forwarding arbitrary employer text.
    const known = [
      'Company',
      'Employer',
      'School',
      'Degree',
      'Job title',
      'Previous email',
      'Email',
      'Last name',
      'First name',
      'Phone',
      'Disability',
      'Gender',
      'I certify',
      'Résumé',
      'Veteran status',
      'Signature',
    ]
    const caption = labels(node)[0]
    const safe = known.find((name) => name.toLowerCase() === caption)
    return ordinal + ' · ' + (safe ?? node.type)
  }
  function describe(node: Element, index: number): Field {
    const manual = {
      label: manualLabel(node, index),
      reason: 'Unsupported · complete manually',
    }
    if (
      !(node instanceof HTMLInputElement) ||
      node.form !== form ||
      !['text', 'email', 'tel', 'url'].includes(node.type)
    )
      return manual
    const mapping = match(node)
    if (
      !mapping ||
      node.readOnly ||
      node.matches(':disabled, [aria-labelledby], [role], [list], [aria-autocomplete], [aria-expanded]') ||
      node.closest('.select__control, [role=combobox], .eeo-section, .custom-question') ||
      protectedSection(node)
    )
      return manual
    const [source, label, alias] = mapping
    const options = [label.toLowerCase(), alias]
    if (source === 'linkedin') options.push('linkedin url')
    const captions = labels(node)
    if (!captions.length || captions.some((c) => !options.includes(c))) return manual
    if (node.type !== 'text' && !compatible(node.type, source)) return manual
    const [group, row] = source.split('.')
    const prefix = group === 'jobData' ? 'Job ' : 'Education '
    const title = /^\d+$/.test(row) ? prefix + (Number(row) + 1) + ' · ' + label : label
    return { label: title, source, existing: node.value !== '' }
  }
  function visible(node: Element) {
    return (
      !node.closest('[hidden], [inert], [aria-hidden=true]') &&
      node.getClientRects().length > 0 &&
      getComputedStyle(node).visibility === 'visible'
    )
  }
  const controls = () =>
    Array.from(
      form.querySelectorAll(
        'input:not([type=hidden],[type=submit],[type=button]),select,textarea,[contenteditable=true]',
      ),
    ).filter(visible)
  const nodes = controls()
  if (!nodes.length || nodes.length > 150) return null
  const fields = nodes.map(describe)
  for (const field of fields) {
    if (field.source && fields.filter((other) => other.source === field.source).length > 1)
      field.reason = 'Ambiguous · complete manually'
  }
  const targets = nodes.map((node, i) =>
    fields[i].source && !fields[i].reason ? (node as HTMLInputElement) : undefined,
  )
  const values = targets.map((node) => node?.value)
  const stamp = () =>
    JSON.stringify([
      form.action,
      form.method,
      form.id,
      form.getAttribute('data-step'),
      nodes.map((node, i) => [
        [
          'type',
          'id',
          'name',
          'data-automation-id',
          'aria-label',
          'autocomplete',
          'pattern',
          'required',
          'maxlength',
          'placeholder',
        ].map((key) => node.getAttribute(key)),
        describe(node, i).source,
      ]),
    ])
  const original = stamp()
  function unchanged() {
    if (!current() || original !== stamp()) return false
    const live = controls()
    return (
      live.length === nodes.length &&
      live.every((node, i) => node === nodes[i] && targets[i]?.value === values[i])
    )
  }
  //= openspec/changes/add-reviewed-autofill/specs/reviewed-autofill/spec.md#requirement-limited-writes
  //# The extension SHALL write only explicitly approved, unambiguous application fields with separate permission for each existing answer replaced.
  function write({ index, value, replace }: Answer, results: string[]) {
    const node = targets[index]
    if (!node || !value.trim()) return
    if (!unchanged()) {
      results[index] = 'Review · form changed'
      return
    }
    if ((node.value && !replace) || node.value === value) return
    if (node.maxLength >= 0 && value.length > node.maxLength) {
      results[index] = 'Review · too long'
      return
    }
    node.value = value
    values[index] = node.value
    node.dispatchEvent(new Event('input', { bubbles: true }))
    if (unchanged()) node.dispatchEvent(new Event('change', { bubbles: true }))
    results[index] = 'Changed'
  }
  async function apply(items: Answer[]) {
    if (!unchanged()) return null
    const results = fields.map(
      (field) => field.reason ?? (field.existing ? 'Skipped · kept existing' : 'Skipped'),
    )
    for (const item of items) write(item, results)
    // Let controlled inputs reconcile. Never retry a rejected edit automatically.
    await new Promise((resolve) => setTimeout(resolve, 450))
    //= openspec/changes/add-reviewed-autofill/specs/reviewed-autofill/spec.md#requirement-field-results
    //# The panel SHALL identify changed, skipped and unresolved fields after each attempt without adding entries or clearing prior answers.
    targets.forEach((node, i) => {
      if (!node) return
      if (!node.isConnected || node.value !== values[i]) results[i] = 'Review · value not retained'
      else if (!node.validity.valid || node.getAttribute('aria-invalid') === 'true')
        results[i] += ' · check validation'
    })
    return results
  }
  function clear() {
    if (page[slot]?.token !== token) return
    observer.disconnect()
    clearTimeout(timer)
    form.removeEventListener('input', clear, true)
    form.removeEventListener('change', clear, true)
    document.removeEventListener('visibilitychange', clear)
    delete page[slot]
  }
  const observer = new MutationObserver(clear)
  observer.observe(form, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: [
      'action',
      'name',
      'type',
      'disabled',
      'hidden',
      'data-step',
      'data-automation-id',
      'readonly',
      'form',
      'value',
    ],
  })
  const timer = setTimeout(clear, expires - Date.now())
  form.addEventListener('input', clear, true)
  form.addEventListener('change', clear, true)
  document.addEventListener('visibilitychange', clear)
  page[slot] = { token, apply, clear }
  return fields
}
