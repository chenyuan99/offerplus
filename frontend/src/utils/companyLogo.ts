import { website } from './applicationTracker';

export const getCompanyDomain = (hostname: string): string => {
  // Extract main domain from hostname (e.g., nvidia.com from www.nvidia.com)
  return hostname.replace('www.', '').split('.').slice(-2).join('.');
};

// Exact host or subdomain match; substring checks would accept e.g. linkedin.com.evil.example
const isHostOrSubdomain = (hostname: string, domain: string): boolean =>
  hostname === domain || hostname.endsWith(`.${domain}`);

const recruitingHosts = [
  'linkedin.com', 'greenhouse.io', 'lever.co', 'myworkdayjobs.com', 'eightfold.ai',
  'ashbyhq.com', 'smartrecruiters.com', 'indeed.com', 'workable.com',
];

function logoHost(link?: string) {
  if (!link) return undefined;
  const url = website(link) ?? website(`https://${link}`);
  if (!url?.hostname.includes('.') || url.username || url.password) return undefined;
  return url.hostname.replace(/^(?:www|jobs|careers)\./, '');
}

export function getCompanyLogo(name: string, link: string | undefined, size: number) {
  const token = import.meta.env.NEXT_PUBLIC_LOGO_DEV_TOKEN;
  if (!token) return undefined;

  const host = logoHost(link);
  const shared = host && recruitingHosts.some(site => isHostOrSubdomain(host, site));
  const params = new URLSearchParams({ token, size: String(size * 2), fallback: '404' });
  if (host && !shared) return `https://img.logo.dev/${host}?${params}`;

  // Only send the employer name. Imported links can contain private query parameters.
  if (!name || name === host || /[:?@#]/.test(name) || !/[\p{L}\p{N}]/u.test(name)) return undefined;
  return `https://img.logo.dev/name/${encodeURIComponent(name)}?${params}`;
}

const toTitleCase = (slug: string): string =>
  slug.replace(/[-_.]/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).trim();

export function applicationEmployer(app: { company_name?: string | null; company_link?: string | null }) {
  const name = app.company_name?.trim();
  if (name) return name;
  // Older applications store either a name or a link here. Keep URL parameters out of AI context.
  const link = app.company_link?.trim() ?? '';
  const url = website(link) ?? website(`https://${link}`);
  if (url?.hostname.includes('.')) return extractCompanyNameFromUrl(url.href).trim();
  return /[?@#:/]/.test(link) ? '' : link;
}

export const extractCompanyNameFromUrl = (companyLink: string): string => {
  try {
    const url = new URL(companyLink);
    const hostname = url.hostname.replace('www.', '');
    const pathname = url.pathname;

    // LinkedIn company pages: /company/<slug>
    if (isHostOrSubdomain(hostname, 'linkedin.com')) {
      const match = /\/company\/([^/]+)/.exec(pathname);
      if (match) return toTitleCase(match[1]);
    }

    // Greenhouse: job-boards.greenhouse.io/<company> or boards.greenhouse.io/<company>
    if (hostname === 'job-boards.greenhouse.io' || hostname === 'boards.greenhouse.io') {
      const slug = pathname.split('/').find(Boolean);
      if (slug) return toTitleCase(slug);
    }

    // Lever: jobs.lever.co/<company>
    if (hostname === 'jobs.lever.co') {
      const slug = pathname.split('/').find(Boolean);
      if (slug) return toTitleCase(slug);
    }

    // Workday: <company>.wd5.myworkdayjobs.com
    if (hostname.endsWith('.myworkdayjobs.com')) {
      return toTitleCase(hostname.split('.')[0]);
    }

    // Eightfold: <company>.eightfold.ai
    if (hostname.endsWith('.eightfold.ai')) {
      return toTitleCase(hostname.split('.')[0]);
    }

    return hostname;
  } catch {
    return companyLink;
  }
};
