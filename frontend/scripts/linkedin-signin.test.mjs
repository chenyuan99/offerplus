import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { preview } from 'vite';

test('LinkedIn on login and registration starts OIDC with a same-origin callback', async t => {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const baseURL = server.resolvedUrls.local[0];
  const page = await browser.newPage({ baseURL, serviceWorkers: 'block' });
  page.setDefaultTimeout(5000);
  await page.route('**/auth/v1/settings*', route => route.fulfill({
    headers: { 'Access-Control-Allow-Origin': '*' },
    json: { external: { linkedin_oidc: true } },
  }));
  // Capture Supabase's actual authorization URL without contacting LinkedIn.
  await page.route('**/auth/v1/authorize**', route => route.fulfill({ body: 'Synthetic provider' }));
  for (const route of ['/login?redirectTo=%2Freferrals', '/register']) {
    await page.goto(route);
    const request = page.waitForRequest('**/auth/v1/authorize**');
    await page.getByRole('button', { name: 'Continue with LinkedIn' }).click();
    const parameters = new URL((await request).url()).searchParams;
    assert.equal(parameters.get('provider'), 'linkedin_oidc');
    const callback = new URL(parameters.get('redirect_to'));
    assert.equal(callback.origin, new URL(baseURL).origin);
    assert.equal(callback.pathname, '/auth/callback');
    assert.match(callback.search, /^\?attempt=[a-f0-9-]{36}$/);
    assert.equal(parameters.get('code_challenge_method').toLowerCase(), 's256');
    await page.waitForURL('**/auth/v1/authorize**');
  }
});
