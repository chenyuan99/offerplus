import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { disclaimer, metaDescription, pages, site, type StudyPage } from '../interview/content';

function escapeText(text: string) {
  const encoded: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return text.replace(/[&<>"']/g, char => encoded[char]);
}

function list(page: StudyPage) {
  if (page.kind === 'problem') {
    const item = page.items[0];
    return [['Hint', item.hint], ['Worked solution', item.solution], ['Follow-up question', item.followUp]]
      .map(([label, body]) => '<details><summary>' + label + '</summary><p>' + escapeText(body) + '</p></details>').join('');
  }
  const items = page.items.map(p => '<li><a href="/interview/problems/' + p.slug + '">' + escapeText(p.title) + '</a></li>');
  const notice = page.kind === 'company' ? '<p>' + escapeText(disclaimer) + '</p>' : '';
  return notice + '<ol>' + items.join('') + '</ol>';
}

const template = readFileSync('dist/index.html', 'utf8');
const links = pages.filter(page => page.kind !== 'problem')
  .map(page => '<a href="' + page.path + '">' + escapeText(page.title) + '</a>').join(' · ');

//= openspec/changes/add-interview-hub/specs/interview-hub/spec.md#requirement-public-pages
//# Public study pages SHALL provide readable HTML, canonical links and a sitemap entry.
function render(page: StudyPage) {
  const title = escapeText(page.title);
  const body = '<main class="mx-auto max-w-3xl p-6"><h1>' + title + '</h1><p>' + escapeText(page.description)
    + '</p>' + list(page) + '<nav>' + links + '</nav></main>';
  const html = template
    .replace('<title>OfferPlus</title>', () => '<title>' + title + ' | OfferPlus</title><link rel="canonical" href="' + site + page.path + '">')
    .replace(/<meta name="description"[^>]*>/, () => '<meta name="description" content="' + escapeText(metaDescription(page)) + '">')
    .replace('<div id="root"></div>', () => '<div id="root">' + body + '</div>');
  const directory = 'dist' + page.path;
  mkdirSync(directory, { recursive: true });
  writeFileSync(directory + '/index.html', html);
}

pages.forEach(render);
const publicRoutes = ['/', '/swelist', '/h1b', '/hardware', '/Rice', '/docs/mcp', '/privacy', '/support', '/terms', '/owlffer'];
const locations = [...publicRoutes, ...pages.map(page => page.path)].map(path => '  <url><loc>' + site + path + '</loc></url>');
writeFileSync('dist/sitemap.xml', [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...locations,
  '</urlset>',
  '',
].join('\n'));
