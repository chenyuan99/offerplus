export const schema = (data = {}) =>
  '<script type="application/ld+json">' +
  JSON.stringify({ '@type': 'JobPosting', title: 'Dev', hiringOrganization: { name: 'Example' }, ...data }) +
  '</script>'
export const fixtures = [
  [
    'LinkedIn',
    'https://www.linkedin.com/jobs/search/?currentJobId=123&trk=feed',
    '<h1 class="top-card-layout__title">Dev</h1><a class="topcard__org-name-link">Example</a>',
  ],
  [
    'Lever',
    'https://jobs.lever.co/example/123/apply',
    '<div class="posting-headline"><h2>Dev</h2></div><div class="posting-company">Example</div>',
  ],
  [
    'Greenhouse',
    'https://job-boards.greenhouse.io/example/jobs/123?gh_src=a',
    '<h1 class="app-title">Dev</h1><i class="company-name">at Example</i>',
  ],
  [
    'Workday',
    'https://example.wd1.myworkdayjobs.com/en-US/job/NY/Dev_123',
    '<h1 data-automation-id="jobPostingHeader">Dev</h1><p data-automation-id="companyName">Example</p>',
  ],
  [
    'JobPosting',
    'https://example.test/jobs?id=123&utm_medium=email',
    schema({ identifier: { value: '123' } }),
  ],
]
