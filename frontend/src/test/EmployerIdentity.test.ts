import { afterEach, expect, it, vi } from 'vitest';
import { applicationEmployer, getCompanyLogo } from '../utils/companyLogo';

afterEach(() => vi.unstubAllEnvs());

it.each([
  ['www.linkedin.com/company/green-labs', 'Green Labs'],
  ['boards.greenhouse.io/green_labs/jobs/123', 'Green Labs'],
  ['job-boards.greenhouse.io/green.labs/jobs/123', 'Green Labs'],
  ['jobs.lever.co/green-labs/123', 'Green Labs'],
  ['green-labs.wd5.myworkdayjobs.com/role', 'Green Labs'],
  ['green-labs.eightfold.ai/role', 'Green Labs'],
  ['linkedin.com.other.test/company/wrong', 'linkedin.com.other.test'],
])('extracts the employer from %s without private application parameters', (path, expected) => {
  const company_link = 'https://' + path + '?token=private#detail';
  expect(applicationEmployer({ company_link })).toBe(expected);
  expect(applicationEmployer({ company_link, company_name: '  Saved  ' })).toBe('Saved');
});

it('only sends an employer name for recruiting hosts and rejects private fallback names', () => {
  vi.stubEnv('NEXT_PUBLIC_LOGO_DEV_TOKEN', 'sample');
  const link = 'https://boards.greenhouse.io/green?invite=private';
  expect(getCompanyLogo('Green & Co', link, 20))
    .toBe('https://img.logo.dev/name/Green%20%26%20Co?token=sample&size=40&fallback=404');
  for (const name of ['', 'boards.greenhouse.io', 'a@b.test', 'https://example.test', '???', '___']) {
    expect(getCompanyLogo(name, link, 20)).toBeUndefined();
  }
  expect(getCompanyLogo('Green', 'careers.green.test/role?q=private', 30))
    .toBe('https://img.logo.dev/green.test?token=sample&size=60&fallback=404');
  expect(getCompanyLogo('Green', 'https://reader@example.test/path', 20))
    .toBe('https://img.logo.dev/name/Green?token=sample&size=40&fallback=404');
  vi.stubEnv('NEXT_PUBLIC_LOGO_DEV_TOKEN', '');
  expect(getCompanyLogo('Green', link, 20)).toBeUndefined();
});
