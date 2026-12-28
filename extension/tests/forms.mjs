export const profile = {
  nameData: { firstName: 'Mira', lastName: 'Park' },
  contactData: { email: 'mira@example.test', phoneNumber: '5550100' },
  linkedin: 'https://example.test/mira',
  educationData: [
    { school: 'Example University', degree: 'BS' },
    { school: 'Sample Institute', degree: 'MS' },
  ],
  jobData: [
    { company: 'North Studio', jobTitle: 'Designer' },
    { company: 'East Studio', jobTitle: 'Researcher' },
  ],
  employmentData: { gender: 'private sentinel' },
  resumeData: { resumeBase64: 'private sentinel' },
}

const input = (label, attrs) => '<label>' + label + '<input ' + attrs + '></label>'
const workday = {
  url: 'https://sample.wd5.myworkdayjobs.com/Careers/job/Boston/Designer_R42/apply',
  heading:
    '<h1 data-automation-id="jobPostingHeader">Designer</h1><div data-automation-id="companyName">Studio</div>',
  form: 'data-automation-id="applicationForm"',
  attr: (key) => 'data-automation-id="' + key + '"',
  first: 'legalNameSection_firstName',
  email: 'email',
  phone: 'phone-number',
  link: 'linkedin',
  education:
    '<section data-automation-id="education-1">' +
    input('School', 'data-automation-id="school"') +
    '</section>',
  work: (n) =>
    '<section data-automation-id="workExperience-' +
    (n + 1) +
    '">' +
    input('Company', 'data-automation-id="company"') +
    input('Job title', 'data-automation-id="jobTitle"') +
    '</section>',
}
const greenhouse = {
  url: 'https://job-boards.greenhouse.io/studio/jobs/42',
  heading: '<h1 class="app-title">Designer</h1><div class="company-name">Studio</div>',
  form: 'id="application_form"',
  attr: (key) => 'name="' + key + '"',
  first: 'first_name',
  email: 'email',
  phone: 'phone',
  link: 'linkedin',
  education: input('School', 'name="job_application[educations_attributes][0][school_name]" id="school--0"'),
  work: (n) =>
    input('Company', 'name="job_application[employments_attributes][' + n + '][company_name]"') +
    input('Job title', 'name="job_application[employments_attributes][' + n + '][title]"'),
}
const lever = {
  url: 'https://jobs.lever.co/studio/r42/apply',
  heading: '<div class="posting-headline"><h2>Designer</h2></div><div class="posting-company">Studio</div>',
  form: 'id="application-form"',
  attr: greenhouse.attr,
  first: 'name',
  email: 'email',
  phone: 'phone',
  link: 'urls[LinkedIn]',
  education: input('School', 'name="cards[custom][school]"'),
  work: (n) => input('Company', 'name="cards[custom][' + n + ']"'),
}
export const forms = { Workday: workday, Greenhouse: greenhouse, Lever: lever }
function extras(platform) {
  if (platform === 'Greenhouse')
    return (
      input('Degree', 'id="degree--0"') +
      input('Degree', 'id="degree--1"') +
      input('School', 'id="school--1"') +
      '<div class="select__control"><span>Prior selection</span>' +
      input('School', 'id="react-select-2-input" role="combobox"') +
      '</div>'
    )
  if (platform === 'Lever')
    return (
      '<section class="custom-question">' +
      input('Previous email', 'name="cards[previous][email]"') +
      '</section>'
    )
  return (
    '<fieldset><legend>Signature</legend>' +
    '<section><h4>Details</h4>' +
    input('Last name', 'data-automation-id="legalNameSection_lastName"') +
    '</section>' +
    '</fieldset>'
  )
}
export function application(platform) {
  const f = forms[platform]
  return (
    f.heading +
    '<form ' +
    f.form +
    ' method="post">' +
    input(
      platform === 'Lever' ? 'Full name<span>✱</span>' : 'First name',
      f.attr(f.first) + ' class="person"',
    ) +
    input('Email', f.attr(f.email) + ' type="email" value="kept@example.test"') +
    input('Phone', f.attr(f.phone) + ' type="tel" pattern="[0-9]{10}"') +
    input(platform === 'Lever' ? 'LinkedIn URL' : 'LinkedIn', f.attr(f.link) + ' type="url"') +
    f.education +
    f.work(0) +
    f.work(1) +
    extras(platform) +
    input('Disability', 'name="disability"') +
    input('Résumé', 'type="file"') +
    input('I certify', 'type="checkbox"') +
    '<button type="button">Next</button><button>Submit</button></form>' +
    '<form action="/sign-in">' +
    input('Email', 'name="email"') +
    input('Password', 'type="password"') +
    '<button>Create account</button></form>'
  )
}
