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
  await page.route('**/rest/v1/**', route => route.fulfill({
    headers: { 'content-range': '0-0/1' },
    json: [{ case_number: 'A1', employer_name: 'Atlas', job_title: 'Engineer', case_status: 'CERTIFIED' }],
  }));
  // Filter functions return arrays of strings, unlike the paginated table.
  await page.route('**/rest/v1/rpc/get_h1b_unique_*', route => route.fulfill({
    json: route.request().url().endsWith('statuses') ? ['CERTIFIED', 'DENIED'] : ['Atlas'],
  }));
  await page.goto(new URL('/h1b', server.resolvedUrls.local[0]).href);
  const field = await page.getByLabel('Search Applications').boundingBox();
  assert.ok(field && field.y + field.height < 640);
  const row = page.getByRole('button', { name: 'A1' });
  await row.press('Enter');
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.getByText('More filters').click();
  await page.getByLabel('Case Status').getByText('DENIED').waitFor({ state: 'attached' });
  await page.getByText('Show Examples').click();
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 640 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  }
});
