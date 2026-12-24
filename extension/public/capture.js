// Runs in Chrome's isolated world only after a popup request. Never read form values.
;(() => {
  const text = (selector) => document.querySelector(selector)?.textContent?.trim() || ''
  const clean = (value) =>
    typeof value === 'string' && value.length <= 300 ? value.trim().replace(/\s+/g, ' ') : ''

  function structuredPosting() {
    const postings = []
    for (const tag of document.querySelectorAll('script[type="application/ld+json"]')) {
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

  function linkedIn(url) {
    const externalId =
      url.searchParams.get('currentJobId') || /\/view\/(?:[^/]*-)?(\d+)\/?$/.exec(url.pathname)?.[1]
    if (/^\d+$/.test(externalId)) url.href = 'https://www.linkedin.com/jobs/view/' + externalId
    return {
      platform: 'LinkedIn',
      externalId,
      title: text('.job-details-jobs-unified-top-card__job-title, .top-card-layout__title, .jobs-details h1'),
      company: text('.job-details-jobs-unified-top-card__company-name, .topcard__org-name-link'),
      description: text('#job-details, .description__text'),
    }
  }

  function greenhouse(url, path, posting) {
    const externalId = path[1] === 'jobs' ? path[2] : url.searchParams.get('gh_jid')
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
      description: text('#content, .job__description'),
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
      return {
        platform: 'Workday',
        externalId: path.at(-1)?.split('_').at(-1),
        title: text('[data-automation-id="jobPostingHeader"]'),
        company: text('[data-automation-id="companyName"]'),
        description: text('[data-automation-id="jobPostingDescription"]'),
      }
    }
    return { platform: posting ? 'JobPosting' : 'Other' }
  }

  function canonicalLink(url, structuredId) {
    const allowed =
      /^(id|gh_jid|currentJobId|job|jid|(?:job|posting|requisition|req|vacancy|position)[_-]?(?:id|code|number|ref))$/i
    const privateKey = /token|session|password|secret|email|auth|^code$/i
    // Build a separate query so removing adjacent private values cannot skip a key.
    const query = new URLSearchParams()
    for (const [key, value] of url.searchParams) {
      if (privateKey.test(key)) continue
      if (allowed.test(key) || (structuredId && value === structuredId)) query.append(key, value)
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
  const url = new URL(location.href)
  if (url.protocol !== 'https:' || url.username || url.password) return null
  const posting = structuredPosting()
  const listing = readListing(url, posting)
  const structuredId = clean(String(posting?.identifier?.value ?? ''))
  const fallback = listing.platform === 'LinkedIn'
    ? linkedInFallback(listing.externalId, {
        title: listing.title || posting?.title,
        company: listing.company || posting?.hiringOrganization?.name,
      })
    : {}
  return {
    title: choose(listing.title || fallback.title, posting?.title),
    company: choose(listing.company || fallback.company, posting?.hiringOrganization?.name),
    platform: listing.platform,
    link: canonicalLink(url, structuredId),
    externalId: clean(listing.externalId || structuredId),
    sponsorship: sponsorship(listing.description || String(posting?.description || '')),
  }
})()
