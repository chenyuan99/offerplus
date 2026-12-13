// Runs in Chrome's isolated world only after a popup request. Never read form values.
(() => {
//= openspec/changes/add-chrome-extension/specs/chrome-extension/spec.md#requirement-listing-identity
//# The extension SHALL associate the preview and checks with the currently selected posting and allow correction before saving.
  const url = new URL(location.href)
  if (url.protocol !== 'https:' || url.username || url.password) return null
  const host = url.hostname
  const path = url.pathname.split('/').filter(Boolean)
  const text = (selector) => document.querySelector(selector)?.textContent?.trim() || ''
  const clean = value => typeof value === 'string' && value.length <= 300 ? value.trim().replace(/\s+/g,' ') : ''
  const structured = []
  for (const tag of document.querySelectorAll('script[type="application/ld+json"]')) {
    if (tag.textContent.length > 500000) continue
    try {
      const data = JSON.parse(tag.textContent)
      for (const item of [data].flat().flatMap(o=>o?.['@graph'] || o)) {
        if ([item?.['@type']].flat().includes('JobPosting')) structured.push(item)
      }
    } catch { /* malformed or unrelated schema */ }
  }
  const posting = structured.length === 1 ? structured[0] : null
  let title, company, description, externalId
  let platform = 'Other'
  if (/(^|\.)linkedin\.com$/.test(host) && path[0] === 'jobs') {
    platform = 'LinkedIn'
    externalId = url.searchParams.get('currentJobId') || url.pathname.match(/\/view\/(?:[^/]*-)?(\d+)\/?$/)?.[1]
    if (/^\d+$/.test(externalId)) url.href = 'https://www.linkedin.com/jobs/view/'+externalId
    title = text('.job-details-jobs-unified-top-card__job-title, .top-card-layout__title, .jobs-details h1')
    company = text('.job-details-jobs-unified-top-card__company-name, .topcard__org-name-link')
    description = text('#job-details, .description__text')
  } else if (/^(boards|job-boards)(\.eu)?\.greenhouse\.io$/.test(host)) {
    platform = 'Greenhouse'
    externalId = path[1] === 'jobs' ? path[2] : url.searchParams.get('gh_jid')
    title = text('.app-title, .job__title h1, h1')
    company = text('.company-name, .job__company').replace(/^at\s+/i,'')
    description = text('#content, .job__description')
  } else if (/^jobs(\.eu)?\.lever\.co$/.test(host)) {
    platform = 'Lever'
    externalId = path[1]
    if (path[2] === 'apply') url.pathname = '/'+path.slice(0,2).join('/')
    title = text('.posting-headline h2')
    company = text('.posting-company') || document.querySelector('.main-header-logo img')?.alt?.replace(/ logo$/i,'')
    description = text('.posting-page .content, .posting-description')
  } else if (host.endsWith('.myworkdayjobs.com')) {
    platform = 'Workday'
    externalId = path.at(-1)?.split('_').at(-1)
    title = text('[data-automation-id="jobPostingHeader"]')
    company = text('[data-automation-id="companyName"]')
    description = text('[data-automation-id="jobPostingDescription"]')
  } else if (posting) platform = 'JobPosting'
  url.hash = ''
  // Avoid sending private query values from arbitrary career pages.
  const allowed = /^(id|gh_jid|currentJobId|job|jid|(?:job|posting|requisition|req|vacancy|position)[_-]?(?:id|code|number|ref))$/i
  const structuredId = clean(String(posting?.identifier?.value ?? ''))
  const privateKey = /token|session|password|secret|email|auth|^code$/i
  for (const key of [...url.searchParams.keys()]) {
    const identifiesPosting = structuredId && url.searchParams.get(key) === structuredId
    if (privateKey.test(key) || (!allowed.test(key) && !identifiesPosting)) url.searchParams.delete(key)
  }
  url.searchParams.sort()
  const schemaTitle = clean(posting?.title), schemaCompany = clean(posting?.hiringOrganization?.name)
  const choose = (value, schema) => {
    const primary = clean(value)
    if (primary && schema && primary.toLowerCase() !== schema.toLowerCase()) return ''
    return primary || schema
  }
  const body = (description || String(posting?.description || '')).replace(/<[^>]*>/g,' ').replace(/\s+/g,' ')
  const denied = /(?:no|without|not (?:provide|offer|eligible for|available for)|unable to (?:provide|offer)) (?:\w+ ){0,4}sponsorship|(?:cannot|can't|will not|do not|unable to) sponsor|sponsorship (?:is )?(?:not available|unavailable)/i
  const offers = /(?:we (?:offer|provide)|eligible for) (?:visa |h-?1b )?sponsorship|(?:visa |h-?1b )sponsorship (?:is )?available|we (?:can|will) sponsor (?:visas|h-?1b)/i
  const sponsorship = denied.test(body) ? 'Denied' : offers.test(body) ? 'Explicit support' : 'Not stated'
  return {title:choose(title,schemaTitle),company:choose(company,schemaCompany),platform,link:url.href,
    externalId:clean(externalId || structuredId),sponsorship}
})()
