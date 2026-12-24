import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { preview } from 'vite';

//= openspec/changes/improve-mobile-h1b/specs/improve-mobile-h1b/spec.md#requirement-mobile-search
//# The explorer SHALL show search on the first phone screen and keep its controls within the viewport.
test('H-1B search and keyboard controls fit a narrow phone', async t => {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 320, height: 640 } });
  page.setDefaultTimeout(5000);
  await page.route('**/rest/v1/h1b_employers*', route => route.fulfill({
    headers: { 'content-range': '0-0/1' },
    json: [{ employer_name: 'Atlas', filings: 12, certified: 10, denied: 2, withdrawn: 0,
      certified_withdrawn: 0, last_decision: '2025-05-01', common_roles: 'Engineer', median_annual_wage: 98000 }],
  }));
  await page.goto(new URL('/h1b', server.resolvedUrls.local[0]).href);
  const search = page.getByLabel('Search employers');
  const field = await search.boundingBox();
  assert.ok(field && field.y + field.height < 640);
  await search.fill('Atlas');
  await page.waitForURL('**/h1b?employer=Atlas');
  const row = page.getByRole('button', { name: 'Atlas' });
  await row.press('Enter');
  const details = page.getByRole('dialog');
  await details.waitFor();
  await details.getByText(/Engineer/).waitFor();
  await page.keyboard.press('Escape');
  await details.waitFor({ state: 'hidden' });
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 640 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  }
});
