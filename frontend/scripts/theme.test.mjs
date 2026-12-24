import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { preview } from 'vite';

test('theme switch fits next to the mobile menu and supports keyboard selection after reload', async t => {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 320, height: 720 }, colorScheme: 'light' });
  await page.goto(server.resolvedUrls.local[0] + 'interview');
  const group = page.getByRole('radiogroup', { name: 'Color theme' });
  const mode = name => group.getByRole('radio', { name });
  const menu = page.getByRole('button', { name: 'Open main menu' });
  await group.waitFor();
  await page.evaluate(() => globalThis.dispatchEvent(new Event('beforeinstallprompt', { cancelable: true })));
  const install = page.getByRole('button', { name: 'Install OfferPlus' });
  await install.waitFor();
  const installBox = await install.boundingBox();
  const switchBox = await group.boundingBox();
  const menuBox = await menu.boundingBox();
  assert.ok(installBox.x + installBox.width <= switchBox.x);
  assert.ok(switchBox.x + switchBox.width <= menuBox.x);
  assert.ok(menuBox.x + menuBox.width <= 320);

  await mode('Dark').click();
  await page.locator('html[data-theme="dark"]').waitFor();
  await page.reload();
  assert.ok(await mode('Dark').isChecked());
  await mode('Dark').press('ArrowRight');
  assert.ok(await mode('System').isChecked());
  await page.locator('html[data-theme="light"]').waitFor();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.locator('html[data-theme="dark"]').waitFor();
  await mode('Light').click();
  await page.locator('html[data-theme="light"]').waitFor();
});

test('public help and privacy links use the dark theme accent and work without a session', async t => {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 320, height: 720 }, colorScheme: 'dark' });
  page.setDefaultTimeout(7000);
  await page.goto(server.resolvedUrls.local[0] + 'support');
  const article = page.getByRole('article');
  const policy = article.getByRole('link', { name: 'Privacy policy' });
  const usesAccent = link => link.evaluate(element => {
    const style = getComputedStyle(element);
    const probe = document.createElement('span');
    probe.style.color = 'var(--op-accent)';
    element.append(probe);
    const expected = getComputedStyle(probe).color;
    probe.remove();
    return style.getPropertyValue('--op-accent').trim() !== '' && style.color === expected;
  });
  assert.ok(await usesAccent(policy));
  await policy.click();
  await article.getByRole('heading', { name: 'Privacy policy' }).waitFor();
  assert.ok(await usesAccent(article.getByRole('link', { name: 'support@offerplus.io' })));
  await article.getByRole('link', { name: 'Help & support' }).click();
  await article.getByRole('heading', { name: 'OfferPlus support' }).waitFor();
});
