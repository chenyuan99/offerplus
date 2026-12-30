import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { createServer } from 'vite';

//= openspec/changes/redesign-homepage/specs/redesign-homepage/spec.md#requirement-accessible-navigation
//# The mobile menu SHALL contain keyboard focus, close on Escape and restore focus to the trigger.
test('keyboard and touch navigation across the signed-in breakpoint', async t => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54321';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'example';
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' });
  t.after(() => server.close());
  await server.listen();
  const url = server.resolvedUrls.local[0];
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1024, height: 768 }, hasTouch: true });
  await page.route('**/*', route => route.request().url().startsWith(url) ? route.continue() : route.abort());
  const email = 'keyboard.and.touch.navigation.with.a.long.address@example.test';
  await page.addInitScript(email => {
    localStorage.setItem('sb-127-auth-token', JSON.stringify({
      user: { id: 'example', email }, access_token: 'example', refresh_token: 'example',
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    }));
  }, email);
  await page.goto(url + 'interview');
  const nav = page.locator('nav.fixed');
  const account = nav.getByRole('button', { name: 'Account menu' });
  const focused = element => element.evaluate(el => el === document.activeElement);
  const press = key => page.keyboard.press(key);
  await account.waitFor();
  assert.equal(await nav.getByRole('link').count(), 8);
  assert.equal(await nav.getByText(email).count(), 0);
  await account.press('Enter');
  await press('Tab');
  assert.ok(await focused(nav.getByRole('link', { name: 'Profile' })));
  await press('Escape');
  assert.ok(await focused(account));
  await account.tap();
  const address = nav.getByText(email);
  await address.waitFor();
  assert.ok((await address.boundingBox()).y >= 64);
  assert.equal(await address.evaluate(el => el.scrollWidth), await address.evaluate(el => el.clientWidth));
  await page.touchscreen.tap(20, 100);
  assert.equal(await account.getAttribute('aria-expanded'), 'false');

  await page.setViewportSize({ width: 1023, height: 768 });
  const trigger = nav.getByRole('button', { name: 'Open main menu' });
  await trigger.press('Space');
  const dialog = page.getByRole('dialog', { name: 'Main menu' });
  const first = dialog.getByRole('button', { name: 'Close main menu' });
  const last = dialog.getByRole('button', { name: 'Sign out' });
  await dialog.waitFor();
  assert.ok(await focused(first));
  await press('Shift+Tab');
  assert.ok(await focused(last));
  await press('Tab');
  assert.ok(await focused(first));
  await dialog.getByRole('radio', { name: 'Dark' }).tap();
  await press('Escape');
  assert.ok(await focused(trigger));
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
  await trigger.tap();
  await page.setViewportSize({ width: 1024, height: 768 });
  await dialog.waitFor({ state: 'hidden' });
  await account.tap();
  assert.ok(await nav.getByRole('radio', { name: 'Dark' }).isChecked());
});
