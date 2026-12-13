import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { preview } from 'vite';

async function checkForm(page) {
  await page.waitForURL('**/register');
  const main = page.getByRole('main');
  await main.locator('input[type="email"]').waitFor();
  await main.locator('input[type="password"]').waitFor();
  await main.getByRole('button', { name: /Google/i }).waitFor();
  await main.getByRole('button', { name: /GitHub/i }).waitFor();
  await main.getByRole('button', { name: 'Sign up', exact: true }).waitFor();
}

//= openspec/changes/restore-registration/specs/registration/spec.md#requirement-working-registration-form
//# The production app SHALL render email and password registration with Google and GitHub options at /register for signed-out visitors.
test('registration works through every entry point in the production build', async (t) => {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({
    baseURL: server.resolvedUrls.local[0],
    serviceWorkers: 'block',
  });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));

  await page.goto('/register');
  await checkForm(page);
  await page.reload();
  await checkForm(page);

  await page.goto('/');
  await page.getByRole('link', { name: 'Register', exact: true }).click();
  await checkForm(page);

  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await page.getByRole('link', { name: 'Get started' }).click();
  await checkForm(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Open main menu' }).click();
  await page.getByRole('link', { name: 'Register', exact: true }).click();
  await checkForm(page);

  await page.goto('/login');
  await page.getByRole('button', { name: 'create a new account' }).click();
  await checkForm(page);

  // Intercept locally. Never create a real account or send a confirmation email.
  await page.route('**/auth/v1/signup*', route => route.fulfill({
    json: { id: 'test-user', email: 'visitor@example.test' },
  }));
  await page.locator('input[type="email"]').fill('visitor@example.test');
  await page.locator('input[type="password"]').fill(crypto.randomUUID());
  await page.getByRole('button', { name: 'Sign up', exact: true }).click();
  await page.getByText(/check your email for the confirmation link/i).waitFor();
  assert.deepEqual(errors, []);
});
