import type { Listing } from './contracts'

export type Field = {
  source?: string
  label: string
  unverifiedRow?: string
  existing?: boolean
  reason?: string
  currentValue?: string
}
export type Answer = { index: number; value: string; replace: boolean }
type Request = {
  probe?: boolean | 'identity'
  formId?: string
  validate?: boolean
  token: string
  listing: Listing
  expires: number
  answers?: Answer[]
  show?: number
}
declare function offerPlusCapture(review: boolean): Listing

// Chrome serializes this function. Keep all runtime dependencies inside it except
// capture.js, already loaded in this document's isolated world by the listing check.
export function applicationForm(request?: Request): Field[] | Promise<string[] | null> | boolean | string | null {
  if (!request) return null
  const { token, listing, answers, expires } = request
  const { platform } = listing
  const slot = Symbol.for('offerplus.application')
  type Review = {
    token: string
    valid?: () => boolean
    show?: (index: number) => boolean
    apply?: (items: Answer[]) => Promise<string[] | null>
    clear: () => void
  }
  const page = document as Document & { [slot]: Review | undefined }
  const previous = page[slot]
  function continueReview(action: Request) {
    const match = previous?.token === token ? previous : undefined
    if (action.show !== undefined) return match?.show?.(action.show) === true
    if (action.validate) return match?.valid?.() === true
    if (!action.answers || !match?.apply) return null
    match.clear()
    return match.apply(action.answers)
  }
  if (request.show !== undefined || request.validate || answers) return continueReview(request)
  if (!request.probe) previous?.clear()

  const selectors: Record<string, string> = {
    Workday:
      'form[data-automation-id="applicationForm"], [data-automation-id="applicationForm"] form, [data-automation-id="applyFlowPage"] form',
    Lever: 'form#application-form',
    Greenhouse: 'form#application_form, form#application-form',
  }
  const requisition = listing.waiting ? listing.formRequisition : listing.externalId
  if (!Object.hasOwn(selectors, platform) || !requisition || window !== window.top) return null
  const forms = () => document.querySelectorAll<HTMLFormElement>(selectors[platform])
  const form = forms()[0]
  const href = location.href
  //= openspec/changes/add-reviewed-autofill/specs/reviewed-autofill/spec.md#requirement-bound-approval
  //# The extension SHALL require fresh approval after a change of active tab, document, job, form, reviewed answer, grant or account.
  // Bind recovery before a profile is chosen. Only an opaque ID leaves the
  // isolated world, even when the step or action includes private parameters.
  function identity() {
    const key = Symbol.for('offerplus.formIdentity')
    const node = form as HTMLFormElement & { [key]?: { context: string; id: string } }
    const context = JSON.stringify([location.href, form.action, form.method, form.id, form.dataset.step])
    if (node[key]?.context !== context) node[key] = { context, id: crypto.randomUUID() }
    return node[key].id
  }
  const expectedForm = request.formId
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
      (!expectedForm || identity() === expectedForm) &&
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
  function workday(node: HTMLElement): Mapping | undefined {
    const id = node.dataset.automationId ?? ''
    const group = node.closest<HTMLElement>(
      '[data-automation-id^="workExperience-"],[data-automation-id^="education-"]',
    )
    if (group) {
      const row = /^(workExperience|education)-(\d+)$/.exec(group.dataset.automationId ?? '')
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
  function match(node: HTMLElement): Mapping | undefined {
    if (platform === 'Workday') return workday(node)
    const key = node.getAttribute('name') || node.id
    if (platform === 'Greenhouse') return greenhouse(key)
    const map = direct[platform]
    return Object.hasOwn(map, key) ? map[key] : undefined
  }
  function labels(node: HTMLInputElement) {
    if (node.form !== form) return []
    return [node.getAttribute('aria-label'), ...Array.from(node.labels ?? [], (label) => label.textContent)]
      .filter(Boolean)
      .map((label) => label!.replace(/[*✱:]/g, '').trim().toLowerCase())
  }
  function compatible(type: string, source: string) {
    if (type === 'email') return source === common.email[0]
    if (type === 'tel') return source === common.phone[0]
    return ['linkedin', 'github', 'website'].includes(source)
  }
  const protectedWords = new Set([
    'signature',
    'signatures',
    'attestation',
    'attest',
    'certify',
    'consent',
    'demographic',
    'demographics',
    'disability',
    'disabilities',
    'veteran',
    'veterans',
    'eeo',
    'sponsor',
    'sponsorship',
    'ethnicity',
    'reference',
    'references',
    'gender',
    'race',
    'citizen',
    'citizenship',
    'disclosure',
    'disclosures',
    'privacy',
    'acknowledge',
    'acknowledgement',
    'acknowledgment',
    'voluntary',
    'agreement',
    'register',
    'password',
    'salary',
    'compensation',
    'criminal',
    'background',
    'age',
    'pronoun',
    'pronouns',
    'dob',
    'authorization',
    'authorisation',
    'visa',
    'nationality',
    'religion',
    'ssn',
    'immigration',
    'attestations',
    'certification',
    'attesting',
  ])
  const phrases = [
    'self identification',
    'self identify',
    'equal opportunity',
    'equal employment',
    'emergency contact',
    'sexual orientation',
    'sign here',
    'legal statement',
    'terms of',
    'create account',
    'sign in',
    'sign up',
    'log in',
    'security code',
    'one time code',
    'date of birth',
    'birth date',
    'social security',
    'right to work',
  ]
  function protectedText(text: string) {
    const words = text
      .replaceAll(/([a-z])([A-Z])/g, '$1 $2')
      .toLowerCase()
      .split(/[^a-z]+/)
    const phrase = ' ' + words.join(' ') + ' '
    return (
      words.some((word) => protectedWords.has(word)) ||
      phrases.some((key) => phrase.includes(' ' + key + ' '))
    )
  }
  function marked(element: Element) {
    const context = [
      'class',
      'id',
      'name',
      'aria-label',
      'title',
      'placeholder',
      'data-automation-id',
      'data-testid',
      'data-section',
    ].map((key) => element.getAttribute(key))
    for (const attribute of ['aria-labelledby', 'aria-describedby']) {
      const references = element.getAttribute(attribute)?.split(/\s+/) ?? []
      for (const id of references) context.push(document.getElementById(id)?.textContent ?? '')
    }
    return context.some((item) => item && protectedText(item))
  }
  const groups = 'section,fieldset,form,[role=group],[role=region],[role=radiogroup]'
  function protectedHeadings(group: Element, node: Element) {
    const headings = group.querySelectorAll('legend,h1,h2,h3,h4,h5,h6,[role=heading]')
    const levels: string[] = []
    for (const heading of headings) {
      if (heading.closest(groups) !== group) continue
      if (!(heading.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)) continue
      const level = Number(heading.getAttribute('aria-level') ?? heading.localName[1]) || 2
      const depth = Math.min(6, Math.max(1, Math.floor(level)))
      if (heading.localName === 'legend' && protectedText(heading.textContent ?? '')) return true
      levels.length = depth
      levels[depth] = heading.textContent ?? ''
    }
    return levels.some(protectedText)
  }
  //= openspec/changes/add-reviewed-autofill/specs/reviewed-autofill/spec.md#requirement-protected-ancestors
  //# The adapter SHALL exclude ordinary inputs inside protected sections at every nesting level and recheck that context before writing.
  function protectedSection(node: Element) {
    for (let group: Element | null = node; group; group = group.parentElement) {
      if (marked(group)) return true
      if (group.matches(groups) && protectedHeadings(group, node)) return true
    }
    return false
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
      'Salary',
      'Compensation',
      'Date of birth',
      'Pronouns',
      'Background check',
      'Sponsorship',
      'Age',
      'Work authorization',
      'I agree',
      'Location',
      'City',
      'Country',
      'Website',
      'GitHub',
      'LinkedIn',
      'Current company',
      'Portfolio',
      'School or university',
      'Full name',
    ]
    const caption = labels(node)[0]
    const safe = known.find((name) => name.toLowerCase() === caption)
    return ordinal + ' · ' + (safe ?? node.type)
  }
  function guarded(node: Element) {
    if (protectedSection(node) || node.matches('input[type=file]')) return true
    if (node instanceof HTMLInputElement) return labels(node).some(protectedText)
    if (node instanceof HTMLSelectElement || node instanceof HTMLTextAreaElement)
      return Array.from(node.labels ?? []).some((label) => protectedText(label.textContent ?? ''))
    return false
  }
  function describe(node: Element, index: number): Field {
    const mapping = node instanceof HTMLElement ? match(node) : undefined
    // Keep only a row key for uncheckable controls. Their answers must never be read.
    const manual = {
      unverifiedRow: mapping?.[0].match(/^(?:jobData|educationData)\.\d+(?=\.)/)?.[0],
      label: manualLabel(node, index),
      reason: 'Unsupported · complete manually',
    }
    if (guarded(node)) return { ...manual, reason: 'Protected · always manual' }
    if (
      !(node instanceof HTMLInputElement) ||
      node.form !== form ||
      !['text', 'email', 'tel', 'url'].includes(node.type)
    )
      return manual
    if (
      !mapping ||
      node.readOnly ||
      node.matches(':disabled, [aria-labelledby], [role], [list], [aria-autocomplete], [aria-expanded]') ||
      node.closest('.select__control, [role=combobox], .custom-question') ||
      node.closest('[aria-readonly]:not([aria-readonly=false]), [aria-disabled]:not([aria-disabled=false])')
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
    return { label: title, source }
  }
  function visible(node: Element) {
    return (
      form.contains(node) &&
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
  if (request.probe) return request.probe === 'identity' ? identity() : true
  const fields = nodes.map((node, index) => describe(node, index))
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
      form.dataset.step,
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
        describe(node, i),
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
  // Leave a revocable, non-replayable entry in the isolated world during a
  // fill. Replacing the review or clearing it invalidates the running loop.
  const filling = { token, clear }
  const consent = () => page[slot] === filling && Date.now() < expires
  //= openspec/changes/add-reviewed-autofill/specs/reviewed-autofill/spec.md#requirement-limited-writes
  //# The extension SHALL write only explicitly approved, unambiguous application fields with separate permission for each existing answer replaced.
  function write({ index, value, replace }: Answer, results: string[]) {
    const node = targets[index]
    if (!node || !value.trim()) return
    if (!unchanged()) {
      results[index] = 'Review · form changed'
      return
    }
    if (node.value && !replace) return
    if (node.value === value) {
      results[index] = 'Skipped · already matched'
      return
    }
    if (node.maxLength >= 0 && value.length > node.maxLength) {
      results[index] = 'Review · too long'
      return
    }
    if (!consent()) {
      results[index] = 'Review · form changed'
      return
    }
    node.value = value
    values[index] = node.value
    node.dispatchEvent(new Event('input', { bubbles: true }))
    if (consent() && unchanged()) node.dispatchEvent(new Event('change', { bubbles: true }))
    results[index] = 'Changed'
  }
  async function apply(items: Answer[]) {
    if (!unchanged()) return null
    const channel = chrome.runtime.connect(chrome.runtime.id, { name: token })
    page[slot] = filling
    const revoke = () => {
      if (page[slot] === filling) clear()
    }
    channel.onDisconnect.addListener(revoke)
    try {
      return await fill(items)
    } finally {
      channel.onDisconnect.removeListener(revoke)
      channel.disconnect()
      revoke()
    }
  }
  async function fill(items: Answer[]) {
    const results = fields.map(
      (field) => field.reason ?? (field.existing ? 'Skipped · kept existing' : 'Skipped'),
    )
    //= openspec/changes/harden-chrome-autofill/specs/chrome-application-context/spec.md#requirement-live-field-consent
    //# Each approved field SHALL require current consent from the reviewing panel for the same connection, grant, job, tab, document and form at execution time.
    for (const item of items) {
      // A busy renderer can receive approval after the panel has gone away.
      // Confirm receipt with the same panel, then consult the local review
      // again at the setter. Neither message carries answers or credentials.
      for (const type of ['authorizeField', 'confirmField']) {
        if (!consent()) return null
        const allowed = await chrome.runtime.sendMessage({ type, token, index: item.index })
        if (allowed !== true) return null
      }
      // Promise continuations run ahead of queued Port.onDisconnect events.
      // Resume in a fresh task so cancellation can invalidate this review.
      await new Promise((resolve) => setTimeout(resolve, 0))
      if (!consent()) return null
      write(item, results)
      if (results[item.index] === 'Review · form changed') break
    }
    // Let controlled inputs reconcile. Never retry a rejected edit automatically.
    await new Promise((resolve) => setTimeout(resolve, 450))
    //= openspec/changes/add-reviewed-autofill/specs/reviewed-autofill/spec.md#requirement-field-results
    //# The panel SHALL identify changed, skipped and unresolved fields after each attempt without adding entries or clearing prior answers.
    targets.forEach((node, i) => {
      if (!node) return
      if (!node.isConnected || !visible(node) || describe(node, i).source !== fields[i].source)
        results[i] = 'Review · form changed'
      else if (node.value !== values[i]) results[i] = 'Review · value not retained'
      else if (!node.validity.valid || node.getAttribute('aria-invalid') === 'true')
        results[i] += ' · check validation'
    })
    if (consent() && current() && original === stamp() && nodes.every(visible)) {
      targets.forEach((node, i) => {
        values[i] = node?.value
      })
      watch({ token, show, clear })
    }
    return results
  }
  //= openspec/changes/add-reviewed-autofill/specs/reviewed-autofill/spec.md#requirement-safe-field-location
  //# The panel SHALL scroll only to the original unchanged control in the verified job and document without writing or triggering an action.
  function show(index: number) {
    const node = nodes[index]
    if (!node || !unchanged()) return false
    node.scrollIntoView({ block: 'center', inline: 'nearest' })
    return true
  }
  function clear() {
    if (page[slot]?.token !== token) return
    observer.disconnect()
    clearTimeout(timer)
    form.removeEventListener('input', clear, true)
    form.removeEventListener('change', clear, true)
    delete page[slot]
  }
  const observer = new MutationObserver(clear)
  let timer: number
  function watch(entry: Review) {
    observer.observe(form, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: [
        'aria-label',
        'aria-labelledby',
        'aria-describedby',
        'data-section',
        'action',
        'name',
        'type',
        'disabled',
        'aria-disabled',
        'aria-readonly',
        'hidden',
        'data-step',
        'data-automation-id',
        'readonly',
        'form',
        'value',
      ],
    })
    timer = globalThis.window.setTimeout(clear, expires - Date.now())
    form.addEventListener('input', clear, true)
    form.addEventListener('change', clear, true)
    page[slot] = entry
  }
  watch({ token, valid: unchanged, apply, clear })
  return fields.map((field, i) => {
    if (!targets[i]) return field
    field.existing = Boolean(values[i])
    return { ...field, currentValue: values[i] || undefined }
  })
}

export async function probeForm(tabId: number, documentId: string, listing: Listing) {
  const [probe] = await chrome.scripting.executeScript({
    target: { tabId, documentIds: [documentId] },
    func: applicationForm,
    args: [{
      token: '',
      expires: Date.now() + 5000,
      listing,
      probe: 'identity',
    }],
  })
  const formId = typeof probe?.result === 'string' ? probe.result : undefined
  return { form: Boolean(formId) || probe?.result === true, formId }
}
