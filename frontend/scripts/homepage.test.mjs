import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { preview } from 'vite';

//= openspec/changes/redesign-homepage/specs/redesign-homepage/spec.md#requirement-product-preview
//# The homepage SHALL show a filterable sample tracker and a visible registration action on a 320 by 640 screen.
//= openspec/changes/redesign-homepage/specs/redesign-homepage/spec.md#requirement-accessible-navigation
//# The mobile menu SHALL contain keyboard focus, close on Escape and restore focus to the trigger.
test('phone visitors can register without scrolling and dismiss the menu by keyboard', async t => {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 320, height: 640 } });
  await page.goto(server.resolvedUrls.local[0]);
  const cta = await page.getByRole('link', { name: 'Get started' }).boundingBox();
  assert.ok(cta && cta.y >= 0 && cta.y + cta.height <= 640);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  const trigger = page.getByRole('button', { name: 'Open main menu' });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Main menu' });
  await dialog.waitFor();
  await page.keyboard.press('Tab');
  assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)));
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.ok(await trigger.evaluate(el => el === document.activeElement));
  await page.setViewportSize({ width: 1440, height: 900 });
  const sample = await page.getByRole('region', { name: 'Sample application tracker' }).boundingBox();
  assert.ok(sample && sample.y + sample.height <= 900);
});
