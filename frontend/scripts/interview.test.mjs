import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { preview } from 'vite';

//= openspec/changes/add-interview-hub/specs/interview-hub/spec.md#requirement-public-pages
//# Public study pages SHALL provide readable HTML, canonical links and a sitemap entry.
test('each study page works as a static document with a public URL', () => {
  const sitemap = readFileSync('dist/sitemap.xml', 'utf8');
  const catalog = JSON.parse(readFileSync('src/interview/problems.json', 'utf8'));
  const paths = [...sitemap.matchAll(/<loc>https:\/\/www\.offerplus\.io(\/interview[^<]*)<\/loc>/g)].map(match => match[1]);
  const expected = [
    '/interview', '/interview/roadmap', '/interview/system-design', '/interview/behavioral',
    ...['stripe', 'github', 'shopify', 'cloudflare', 'pimco'].map(slug => '/interview/company/' + slug),
    ...catalog.map(item => '/interview/problems/' + item.slug),
  ];
  assert.deepEqual([...paths].sort(), expected.sort());
  assert.doesNotMatch(sitemap, /dashboard|profile|referrals|login|<loc>[^<]*\?/i);
  for (const path of paths) {
    const html = readFileSync('dist' + path + '/index.html', 'utf8');
    assert.ok(html.includes('<link rel="canonical" href="https://www.offerplus.io' + path + '">'));
    assert.match(html, /<h1>[^<]+<\/h1>/);
    assert.match(html, /<meta name="description" content="[^"]+"/);
    if (path.includes('/problems/')) assert.match(html, /<summary>Worked solution<\/summary><p>[^<]+/);
  }
  for (const item of catalog) assert.ok(paths.includes('/interview/problems/' + item.slug));
});

test('a guest can find a question and track completion on a phone', async t => {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 360, height: 760 } });
  await page.goto(server.resolvedUrls.local[0] + 'interview');
  await page.getByRole('searchbox', { name: 'Search exercises' }).fill('shipment');
  await page.getByRole('link', { name: /Reconcile two shipment scans/ }).click();
  await page.getByText('Worked solution', { exact: true }).click();
  await page.getByText(/Start each code at zero/).waitFor();
  await page.getByLabel('Completed on this device').check();
  await page.getByRole('link', { name: /View study plan/ }).click();
  await page.getByText(/^1 of \d+ completed$/).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.locator('html[data-theme="dark"]').waitFor();
  const active = page.locator('nav a[href="/interview"][aria-current="page"]');
  assert.deepEqual(await active.evaluate(el => {
    const underline = getComputedStyle(el, '::after');
    return [getComputedStyle(el).fontWeight, underline.height, underline.bottom, underline.backgroundColor];
  }), ['700', '2px', '0px', 'rgb(239, 172, 194)']);
  assert.equal(await active.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
});
