import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { chromium, devices, webkit } from 'playwright';
import { preview } from 'vite';

const readJson = file => JSON.parse(readFileSync(file, 'utf8'));

test('Vercel serves PWA files before the SPA fallback and generic script rule', () => {
  const { routes } = readJson('vercel.json');
  const route = path => routes.find(rule => new RegExp('^' + rule.src + '$').test(path));
  const manifest = readJson('public/manifest.webmanifest');
  for (const path of ['/offline.html', '/manifest.webmanifest', '/icons/apple-touch-icon.png',
    ...manifest.icons.map(icon => icon.src)]) {
    const rule = route(path);
    assert.equal(path.replace(new RegExp(rule.src), rule.dest), path);
  }
  assert.match(route('/sw.js').headers['cache-control'], /max-age=0/);
  assert.equal(route('/dashboard').dest, '/index.html');
  assert.equal(route('/interview/problems/example').dest, '/interview/$1/index.html');
  assert.deepEqual(manifest.shortcuts.map(item => item.url), ['/add-application', '/dashboard']);
});

async function openApp(t, options = {}, plugins = []) {
  const server = await preview({ plugins, preview: { host: '127.0.0.1', port: 0 } });
  t.after(() => server.close());
  const engine = process.env.PWA_WEBKIT && options.defaultBrowserType === 'webkit' ? webkit : chromium;
  const browser = await engine.launch();
  t.after(() => browser.close());
  const page = await browser.newPage(options);
  page.setDefaultTimeout(10000);
  const url = server.resolvedUrls.local[0];
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.getByRole('link', { name: 'Get started' }).waitFor();
  return { page, url, install: page.getByRole('button', { name: 'Install OfferPlus' }) };
}

//= openspec/changes/fix-pwa-installation/specs/pwa/spec.md#requirement-app-installation
//# The app SHALL offer native installation when available, show iOS installation instructions and hide the action in standalone mode or after installation.
test('Android receives a single-use prompt and hides install after completion', async t => {
  const { page, install } = await openApp(t, devices['Pixel 5']);
  const offer = () => page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    event.prompt = async () => { document.title = 'Prompt opened'; };
    return !window.dispatchEvent(event);
  });
  assert.ok(await offer());
  await install.click();
  assert.equal(await page.title(), 'Prompt opened');
  await install.waitFor({ state: 'hidden' });
  await offer();
  await install.waitFor();
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await install.waitFor({ state: 'hidden' });
});

test('iPhone visitors get dismissible instructions unless already standalone', async t => {
  const { page, install } = await openApp(t, { ...devices['iPhone 13'], viewport: { width: 320, height: 640 } });
  assert.equal(await page.evaluate(() => document.querySelector('nav').scrollWidth), 320);
  await install.click();
  const dialog = page.getByRole('dialog', { name: 'Install OfferPlus' });
  await dialog.getByText('Add to Home Screen').waitFor();
  await dialog.getByRole('button', { name: 'Done' }).click();
  await dialog.waitFor({ state: 'hidden' });
  await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('link', { name: 'Get started' }).waitFor();
  assert.equal(await install.count(), 0);
});

async function waitForControl(page) {
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
}

//= openspec/changes/fix-pwa-installation/specs/pwa/spec.md#requirement-offline-launch
//# The service worker SHALL cache versioned public build files, serve the homepage or a retry page offline and leave private responses uncached.
test('first install caches public files, keeps private URLs out and supports offline retry', async t => {
  const { page, url } = await openApp(t);
  await waitForControl(page);
  const session = await page.context().newCDPSession(page);
  const manifest = await session.send('Page.getAppManifest');
  assert.deepEqual(manifest.errors, []);
  const icons = JSON.parse(manifest.data).icons.filter(icon => icon.type === 'image/png');
  assert.deepEqual(icons.map(icon => icon.sizes), ['192x192', '512x512', '512x512']);
  assert.equal(icons[2].purpose, 'maskable');
  icons.push({ src: await page.locator('link[rel="apple-touch-icon"]').getAttribute('href'), sizes: '180x180' });
  for (const icon of icons) {
    const size = await page.evaluate(async src => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return image.naturalWidth + 'x' + image.naturalHeight;
    }, icon.src);
    assert.equal(size, icon.sizes);
  }

  await page.evaluate(() => fetch('/api/private?test=1').then(response => response.text()));
  await page.goto(url + 'dashboard?test=1', { waitUntil: 'domcontentloaded' });
  const cached = await page.evaluate(async () => {
    const stores = await Promise.all((await caches.keys()).map(name => caches.open(name)));
    return (await Promise.all(stores.map(cache => cache.keys()))).flat().map(key => key.url);
  });
  assert.ok(cached.every(key => !/private|dashboard|login|test=1/.test(key)));
  assert.ok(cached.some(key => key.endsWith('.css')));
  assert.ok(cached.some(key => key.endsWith('.js')));

  await page.context().setOffline(true);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.getByRole('link', { name: 'Get started' }).waitFor();
  await page.goto(url + 'add-application', { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: "You're offline" }).waitFor();
  await page.context().setOffline(false);
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.waitForURL(/login\?redirectTo=%2Fadd-application/i, { waitUntil: 'domcontentloaded' });
});

test('upgrading a legacy worker replaces the stale shell and keeps unrelated caches', async t => {
  let legacy = true;
  const { page } = await openApp(t, {}, [{
    name: 'legacy-worker-fixture',
    configurePreviewServer(server) {
      server.middlewares.use('/sw.js', (_req, res, next) => {
        if (!legacy) return next();
        res.setHeader('Content-Type', 'application/javascript');
        res.end(`self.addEventListener('activate', event => event.waitUntil(Promise.all([
          caches.open('offersplus-v1').then(cache => cache.put('/', new Response('old shell'))),
          caches.open('other-app'), self.clients.claim()
        ])))`);
      });
    },
  }]);
  await waitForControl(page);
  assert.ok(await page.evaluate(() => caches.has('offersplus-v1')));
  legacy = false;
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    await registration.update();
    const worker = registration.installing ?? registration.waiting;
    if (worker.state === 'installed') return;
    await new Promise((resolve, reject) => worker.addEventListener('statechange', () => {
      if (worker.state === 'installed') resolve();
      if (worker.state === 'redundant') reject(new Error('Worker upgrade failed'));
    }));
  });
  // Release the last controlled page so the new worker can activate safely.
  const url = page.url();
  await page.goto('about:blank');
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await waitForControl(page);
  await page.evaluate(async () => {
    const { active } = await navigator.serviceWorker.ready;
    if (active.state !== 'activated') {
      await new Promise(resolve => active.addEventListener('statechange', resolve, { once: true }));
    }
  });
  assert.equal(await page.evaluate(() => caches.has('offersplus-v1')), false);
  assert.ok(await page.evaluate(() => caches.has('other-app')));
  await page.context().setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('link', { name: 'Get started' }).waitFor();
});
