//= openspec/changes/unify-chrome-panel/specs/panel-session/spec.md#requirement-coherent-posting
//# The extension SHALL reject partial listing transitions and verify the current account bookmark against the reviewed posting before reporting a history match or recording an application.
// Bind a schema requisition to the sanitized destination, never a substring,
// fragment, tracking parameter or an ID supplied only by the previous page.
function offerPlusDestination(listing, id) {
  if (!id) return true
  const url = new URL(listing.link)
  if (listing.platform !== 'JobPosting') return id === listing.externalId
  const selected = [...url.searchParams].filter(([key]) => /^(?:id|job|jid|gh_jid|currentJobId|(?:job|posting|requisition|req|vacancy|position)[_-]?(?:id|code|number|ref))$/i.test(key))
  if (selected.length) return selected.every(([, value]) => value === id)
  return url.pathname.split('/').findLast(Boolean) === id ||
    [...url.searchParams.values()].includes(id)
}

function offerPlusRendered(previous, next, id) {
  if (!offerPlusDestination(next, id)) return false
  if (!previous) return true
  const sameRole = previous.title.toLowerCase() === next.title.toLowerCase()
  const sameEmployer = previous.company.toLowerCase() === next.company.toLowerCase()
  if (previous.link === next.link)
    return previous.structuredId === id && previous.externalId === next.externalId && sameRole && sameEmployer
  // A provider ID derived from the URL can change before either field renders.
  // Similar jobs need a fresh document when the transition cannot be proved.
  return Boolean(next.title && next.company && next.externalId) &&
    next.externalId !== previous.externalId && (!previous.structuredId || Boolean(id)) &&
    !sameRole && !sameEmployer
}

// A Workday URL identifies the form, even when it cannot yet identify a
// rendered listing. Contradictions must revoke both automatic and manual use.
function offerPlusWorkdayStep(prior, result, structuredId, ambiguous) {
  const query = new URL(result.link).searchParams
  if (ambiguous || !result.externalId || !offerPlusDestination(result, structuredId) ||
      [...query.values()].some((value) => value !== result.externalId)) return 'conflict'
  if (prior?.platform !== 'Workday' || prior.link !== result.link || prior.externalId !== result.externalId)
    return result.title || result.company ? 'unmatched' : 'missing'
  const differs = (value, expected) => value && value.toLowerCase() !== expected.toLowerCase()
  return differs(result.title, prior.title) || differs(result.company, prior.company) ? 'conflict' : 'match'
}

// Runs in Chrome's isolated world only on request. Never read form values.
globalThis.offerPlusCapture = function offerPlusCapture(review) {
  const controls = 'form, input, textarea, select, [contenteditable], [role="textbox"]'
  const text = (selector) => {
    const node = document.querySelector(selector)
    if (!node || node.closest(controls) || node.querySelector(controls)) return ''
    return node.textContent.trim()
  }
  const clean = (value) =>
    typeof value === 'string' && value.length <= 300 ? value.trim().replace(/\s+/g, ' ') : ''

  let multiplePostings = false
  function structuredPosting() {
    const postings = []
    for (const tag of document.querySelectorAll('script[type="application/ld+json"]')) {
      if (tag.closest(controls)) continue
      if (tag.textContent.length > 500000) continue
      try {
        const data = JSON.parse(tag.textContent)
        for (const item of [data].flat().flatMap((o) => o?.['@graph'] || o)) {
          if ([item?.['@type']].flat().includes('JobPosting')) postings.push(item)
        }
      } catch {
        /* malformed or unrelated schema */
      }
    }
    multiplePostings = postings.length > 1
    return postings.length === 1 ? postings[0] : null
  }

  // LinkedIn can update the selected ID before replacing the tab title.
  // This property lives in Chrome's isolated world for the current document.
  function currentTabTitle(id) {
    const key = Symbol.for('offerplus.linkedin.tab')
    const label = document.title.replace(/^\(\d+\)\s*/, '').trim()
    if (document[key]?.label !== label) document[key] = { id, label }
    return document[key].id === id ? label : ''
  }

  function linkedInFallback(id, existing) {
    if (!/^\d+$/.test(id)) return {}
    const parts = currentTabTitle(id).split('|').map(clean)
    const [title, company, site] = parts
    if (parts.length !== 3 || site !== 'LinkedIn' || !title || !company) return {}
    if (/^(jobs|job search|search results|linkedin)$/i.test(title)) return {}
    // Never combine a stale header with a different job's company.
    const matches = (value, expected) => !clean(value) || clean(value).toLowerCase() === expected.toLowerCase()
    if (!matches(existing.title, title) || !matches(existing.company, company)) return {}
    return { title, company }
  }

  function linkedInDescription(id) {
    const classic = text('#job-details, .description__text')
    if (classic || !/^\d+$/.test(id)) return classic
    // In the split layout, the job pane and the results rail are separate lazy columns.
    const headings = [...document.querySelectorAll('[data-testid="lazy-column"] h2')].filter((heading) => {
      if (heading.textContent.trim() !== 'About the job') return false
      const pane = heading.closest('[data-testid="lazy-column"]')
      const roles = pane.querySelectorAll('a[href*="/jobs/view/"]')
      return roles.length === 1 && roles[0].pathname?.replace(/\/$/, '') === '/jobs/view/' + id
    })
    if (headings.length !== 1) return ''
    const body = headings[0].parentElement.nextElementSibling
    if (!body?.matches('div') || body.children.length !== 1 || !body.firstElementChild.matches('span')) return ''
    if (body.closest(controls) || body.querySelector(controls)) return ''
    return body.firstElementChild.innerText.trim()
  }

  function linkedIn(url) {
    const externalId =
      url.searchParams.get('currentJobId') || /\/view\/(?:[^/]*-)?(\d+)\/?$/.exec(url.pathname)?.[1]
    if (/^\d+$/.test(externalId)) url.href = 'https://www.linkedin.com/jobs/view/' + externalId
    return {
      platform: 'LinkedIn',
      externalId,
      title: text('.job-details-jobs-unified-top-card__job-title, .top-card-layout__title, .jobs-details h1'),
      company: text('.job-details-jobs-unified-top-card__company-name, .topcard__org-name-link'),
      description: linkedInDescription(externalId),
    }
  }

  function greenhouse(url, path, posting) {
    const externalId = path[1] === 'jobs' ? path[2] : url.searchParams.get('gh_jid')
    if (path[1] === 'jobs' && /^\d+$/.test(externalId) && path[3] === 'apply')
      url.pathname = '/' + path.slice(0, 3).join('/')
    const title = clean(text('.app-title, .job__title h1, h1'))
    let company = text('.company-name, .job__company').replace(/^at\s+/i, '')
    // Some boards show only a logo. Match the entire heading because roles can contain " at ".
    if (!company && !posting?.hiringOrganization?.name && /^\d+$/.test(externalId) && title) {
      const prefix = 'Job Application for ' + title + ' at '
      const label = document.title.trim().replace(/\s+/g, ' ')
      if (label.startsWith(prefix)) company = clean(label.slice(prefix.length))
    }
    return {
      platform: 'Greenhouse',
      externalId,
      title,
      company,
      description: text(review ? 'main #content, .job__description' : '#content, .job__description'),
    }
  }

  function workdayEmployer(company) {
    const header = text('[data-automation-id="headerTitle"] h1')
    const brand = clean(/^careers at (.+)$/i.exec(header)?.[1])
    // A Workday payroll label can include an internal code and country, e.g. "2100 NVIDIA USA".
    const coded = /^\d{4,6} (.+)$/.exec(company)
    if (!brand || !coded) return company
    const name = coded[1].toLowerCase()
    const expected = brand.toLowerCase()
    return name === expected || name === expected + ' usa' ? brand : company
  }

  //= openspec/changes/harden-chrome-autofill/specs/chrome-application-context/spec.md#requirement-conflicting-workday-evidence
  //# The extension SHALL block recovery and filling whenever a public Workday label or structured posting destination contradicts the current job.
  function workdayConflict(result, prior) {
    const values = (name) => Array.from(document.querySelectorAll('[data-automation-id="' + name + '"]'))
      .filter((node) => !node.closest(controls) && !node.querySelector(controls))
      .map((node) => clean(node.textContent)).filter(Boolean)
    const differs = (a, b) => a.toLowerCase() !== b.toLowerCase()
    if (values('jobPostingHeader').some((title) => differs(title, result.title)) ||
        values('companyName').some((label) => differs(workdayEmployer(label), result.company)) ||
        values('jobRequisitionId').some((id) => id !== result.externalId)) return true

    if (listing.applyStep) {
      const employer = result.company || (prior?.link === result.link && prior.company)
      const brands = values('headerTitle').map((label) => /^careers at (.+)$/i.exec(label)?.[1]).filter(Boolean)
      if (brands.some((brand) => differs(brand, employer || brands[0]))) return true
    }

    const current = new URL(result.link)
    const disagrees = (address) => {
      const destination = new URL(address, current)
      const path = destination.pathname.split(/\/apply(?:\/|$)/)[0].replace(/\/$/, '')
      return destination.origin !== current.origin || path !== current.pathname ||
        [...destination.searchParams].some(([key, value]) => jobParameter.test(key) && value !== result.externalId)
    }
    try {
      return disagrees(location.href) || (posting?.url != null &&
        (typeof posting.url !== 'string' || disagrees(posting.url)))
    } catch {
      return true
    }
  }

  function readListing(url, posting) {
    const host = url.hostname
    const path = url.pathname.split('/').filter(Boolean)
    if (/(^|\.)linkedin\.com$/.test(host) && path[0] === 'jobs') return linkedIn(url)
    if (/^(boards|job-boards)(\.eu)?\.greenhouse\.io$/.test(host)) return greenhouse(url, path, posting)
    if (/^jobs(\.eu)?\.lever\.co$/.test(host)) {
      if (path[2] === 'apply') url.pathname = '/' + path.slice(0, 2).join('/')
      return {
        platform: 'Lever',
        externalId: path[1],
        title: text('.posting-headline h2'),
        company:
          text('.posting-company') ||
          document.querySelector('.main-header-logo img')?.alt?.replace(/ logo$/i, ''),
        description: text('.posting-page .content, .posting-description'),
      }
    }
    if (host.endsWith('.myworkdayjobs.com')) {
      const step = path.indexOf('apply')
      const slug = path[step - 1] ?? ''
      const separator = slug.lastIndexOf('_')
      const applyStep =
        path.includes('job') &&
        step > path.indexOf('job') &&
        separator >= 0 &&
        /^[\w-]+$/.test(slug.slice(separator + 1))
      if (applyStep) {
        path.splice(step)
        url.pathname = '/' + path.join('/')
      } else if (path.includes('job') && url.pathname.endsWith('/')) {
        url.pathname = url.pathname.slice(0, -1)
      }
      return {
        platform: 'Workday',
        externalId: path.at(-1)?.split('_').at(-1),
        title: text('[data-automation-id="jobPostingHeader"]'),
        company: text('[data-automation-id="companyName"]'),
        description: text('[data-automation-id="jobPostingDescription"]'),
        applyStep,
      }
    }
    return posting
      ? { platform: 'JobPosting', title: text('h1'), company: text('[itemprop="hiringOrganization"], .company-name') }
      : { platform: 'Other' }
  }

  const jobParameter =
    /^(id|gh_jid|currentJobId|job|jid|(?:job|posting|requisition|req|vacancy|position)[_-]?(?:id|code|number|ref))$/i
  function canonicalLink(url, structuredId) {
    const privateKey = /token|session|password|secret|email|auth|^code$/i
    // Build a separate query so removing adjacent private values cannot skip a key.
    const query = new URLSearchParams()
    for (const [key, value] of url.searchParams) {
      if (privateKey.test(key)) continue
      if (!/^[a-z0-9._-]{1,160}$/i.test(value)) continue
      if (jobParameter.test(key) || (structuredId && value === structuredId)) query.append(key, value)
    }
    query.sort()
    url.search = query.toString()
    url.hash = ''
    return url.href
  }

  function sponsorship(description) {
    // Exclude both delimiters inside a tag so each match stops at the next bracket.
    const body = description.replace(/<[^<>]*>/g, ' ').replace(/\s+/g, ' ')
    const denials = [
      /(?:no|without) (?:\w+ ){0,4}sponsorship/i,
      /not (?:provide|offer|eligible for|available for) (?:\w+ ){0,4}sponsorship/i,
      /unable to (?:provide|offer) (?:\w+ ){0,4}sponsorship/i,
      /(?:cannot|can't|will not|do not|unable to) sponsor/i,
      /sponsorship (?:is )?(?:not available|unavailable)/i,
    ]
    const offers = [
      /(?:we (?:offer|provide)|eligible for) (?:visa |h-?1b )?sponsorship/i,
      /(?:visa |h-?1b )sponsorship (?:is )?available/i,
      /we (?:can|will) sponsor (?:visas|h-?1b)/i,
    ]
    if (denials.some((pattern) => pattern.test(body))) return 'Denied'
    if (offers.some((pattern) => pattern.test(body))) return 'Explicit support'
    return 'Not stated'
  }

  function choose(value, fallback) {
    const primary = clean(value)
    const schema = clean(fallback)
    if (primary && schema && primary.toLowerCase() !== schema.toLowerCase()) return ''
    return primary || schema
  }

  //= openspec/changes/add-chrome-extension/specs/chrome-extension/spec.md#requirement-listing-identity
  //# The extension SHALL associate the preview and checks with the currently selected posting and allow correction before saving.
  if (document.contentType === 'application/pdf') return null
  const url = new URL(location.href)
  if (url.protocol !== 'https:' || url.username || url.password) return null
  const posting = review ? null : structuredPosting()
  const listing = readListing(url, posting)
  // Never use an application step, invite or applicant-specific URL as a bookmark.
  if (/\/(apply|application|applications|candidate|login|signin|profile|invite)(\/|$)|%40|@/i.test(url.pathname)) return null
  if (review) {
    const description = listing.description ??
      text('#job-details, .description__text, .job__description, .posting-page .content, .posting-description, [data-automation-id="jobPostingDescription"], main #content')
    return description.slice(0, 20000)
  }
  const identifier = posting?.identifier
  const rawId = identifier && typeof identifier === 'object' ? identifier.value : identifier
  const structuredId = clean(String(rawId ?? ''))
  const fallback = listing.platform === 'LinkedIn'
    ? linkedInFallback(listing.externalId, {
        title: listing.title || posting?.title,
        company: listing.company || posting?.hiringOrganization?.name,
      })
    : {}
  const company = choose(listing.company || fallback.company, posting?.hiringOrganization?.name)

  function resolvePosting(result) {
    // Keep the last rendered identity in this document's isolated world. A new
    // URL (including a provider ID derived from it) is not evidence of a render.
    const key = Symbol.for('offerplus.rendered')
    const prior = document[key]
    // A byline that matched the original employer is another rendering signal.
    // Compare locally only. Never include the contents of an arbitrary paragraph.
    const byline = listing.platform === 'JobPosting' && clean(text('h1 + p')) === company
    const conflict = (listing.platform === 'Workday' && (multiplePostings || workdayConflict(result, prior))) ||
      (listing.title && posting?.title && !result.title) ||
      (listing.company && posting?.hiringOrganization?.name && !company)
    const incomplete = (identifier != null && !structuredId) || (prior?.byline && !byline)
    const step = listing.applyStep && offerPlusWorkdayStep(prior, result, structuredId, multiplePostings || conflict)
    if (step === 'match' && !incomplete) {
      result.title = result.title || prior.title
      result.company = result.company || prior.company
      if (!listing.description && !posting?.description) result.sponsorship = prior.sponsorship
      return result
    }
    //= openspec/changes/harden-chrome-autofill/specs/chrome-application-context/spec.md#requirement-incomplete-workday-evidence
    //# The panel SHALL offer local confirmation for consistent incomplete Workday forms within the original five seconds without treating a URL hint as a verified listing.
    const rendered = offerPlusRendered(prior, result, structuredId) ||
      (listing.platform === 'Workday' && prior && structuredId && structuredId === result.externalId &&
        prior.link !== result.link && prior.externalId !== result.externalId && result.title && result.company &&
        prior.title.toLowerCase() !== result.title.toLowerCase())
    if (conflict || step === 'conflict' || incomplete || !rendered) {
      const recoverable = step && step !== 'conflict' && !conflict
      // A previous title can still be visible under the new address. Never copy it into a new review.
      const staleTitle = prior && prior.link !== result.link && prior.title === result.title
      return {
        waiting: true,
        link: result.link,
        title: recoverable && !staleTitle ? result.title : '',
        company: recoverable ? result.company : '',
        externalId: '',
        ...(recoverable && { formRequisition: result.externalId }),
        platform: result.platform,
        sponsorship: '',
      }
    }
    if (step && (!result.title || !result.company)) result.formRequisition = result.externalId
    if (result.title && result.company) document[key] = { ...result, structuredId, byline }
    return result
  }

  return resolvePosting({
    title: choose(listing.title || fallback.title, posting?.title),
    company: listing.platform === 'Workday' ? workdayEmployer(company) : company,
    platform: listing.platform,
    link: canonicalLink(url, structuredId),
    externalId: clean(listing.externalId || structuredId),
    sponsorship: sponsorship(listing.description || String(posting?.description || '')),
  })
}
