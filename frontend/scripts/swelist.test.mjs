import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { preview } from 'vite';

const { routes } = JSON.parse(readFileSync('vercel.json', 'utf8'));
const match = path => routes.find(rule => new RegExp('^' + rule.src + '$').test(path));
const anchors = 'top sections demo demo-title run offerplus apply tracker profile skills resume jobgpt'.split(' ');
const chrome = process.env.CHROME_CHANNEL;
const assets = 'https://yuanchen.io/swelist';
const media = assets + '/demo/which-resume';
const live = process.env.SWELIST_LIVE_MEDIA === '1';
const guide = 'https://www.offerplus.io/swelist';

// Apply the checked-in static routes ahead of Vite's SPA fallback. No CDN emulation.
async function start(t) {
  if (process.env.SWELIST_PORT) return 'http://127.0.0.1:' + Number(process.env.SWELIST_PORT);
  const server = await preview({
    preview: { host: '127.0.0.1', port: 0 },
    plugins: [{
      name: 'test-swelist-routes',
      configurePreviewServer(instance) {
        instance.middlewares.use((req, res, next) => {
          const url = new URL(req.url, 'http://localhost');
          if (!url.pathname.startsWith('/swelist')) return next();
          const rule = match(url.pathname);
          for (const [name, value] of Object.entries(rule.headers)) res.setHeader(name, value);
          if (rule.status) return res.writeHead(rule.status).end();
          req.url = url.pathname.replace(new RegExp(rule.src), rule.dest) + url.search;
          next();
        });
      },
    }],
  });
  t.after(() => server.close());
  return server.resolvedUrls.local[0].slice(0, -1);
}

async function open(t, width = 1280, allowMedia = false) {
  const origin = await start(t);
  const browser = await chromium.launch({
    channel: chrome,
    args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1' + (allowMedia ? ', EXCLUDE yuanchen.io' : '')],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width, height: 800 } });
  page.setDefaultTimeout(7000);
  return { origin, page };
}

//= openspec/changes/serve-public-swelist/specs/public-swelist/spec.md#requirement-reviewed-export
//# The guide SHALL publish the Swelist title, canonical sharing metadata and versioned styles and scripts from one reviewed source.
test('only the reviewed assets and metadata ship at both public URLs', async t => {
  const origin = await start(t);
  const html = readFileSync('dist/swelist/index.html', 'utf8');
  assert.ok(html.includes('<title>swelist — Find jobs in your terminal and save to OfferPlus</title>'));
  assert.ok(html.includes('rel="canonical" href="' + guide + '"'));
  assert.ok(html.includes('property="og:url" content="' + guide + '"'));
  assert.ok(html.includes('property="og:image" content="' + assets + '/social-preview.png"'));
  assert.ok(readFileSync('dist/sitemap.xml', 'utf8').includes('<loc>' + guide + '</loc>'));
  assert.doesNotMatch(html, /forward\.js|supabase|\/assets\//);
  for (const name of ['site.css', 'commands.js']) {
    const version = createHash('sha256').update(readFileSync('dist/swelist/' + name)).digest('hex').slice(0, 12);
    assert.ok(html.includes('/swelist/' + name + '?v=' + version));
  }
  for (const path of ['/swelist', '/swelist/']) {
    const response = await fetch(origin + path, { redirect: 'error' });
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(response.headers.get('cross-origin-embedder-policy'), 'credentialless');
    assert.match(response.headers.get('cache-control'), /must-revalidate/);
    assert.equal(await response.text(), html);
  }
  for (const file of readdirSync('dist/swelist', { recursive: true })) {
    if (file === 'demo' || file === 'index.html') continue;
    assert.ok(['commands.js', 'site.css', 'owlffer.svg', 'demo/transcript.txt', 'demo/which-resume.en.vtt'].includes(file));
    const path = '/swelist/' + file;
    assert.ok(match(path).dest && html.includes(path), file);
    const result = await fetch(origin + path, { method: 'HEAD' });
    assert.equal(result.status, 200);
    assert.doesNotMatch(result.headers.get('content-type'), /html/);
  }
  for (const path of ['index.html', 'private', 'other.js', 'forward.js', 'demo/other.mp4', 'demo/which-resume.mp4', '.env']) {
    const rejected = await fetch(origin + '/swelist/' + path);
    assert.equal(rejected.status, 404, path);
    // Vercel may include the underlying file on a status-only route. Never render it.
    if (!process.env.SWELIST_PORT) {
      assert.match(rejected.headers.get('content-type'), /text\/plain/);
      assert.match(rejected.headers.get('content-security-policy'), /default-src 'none'/);
    }
  }
  for (const path of ['/swelist-other', '/saved-jobs', '/dashboard', '/profile', '/resumegpt']) {
    assert.equal(match(path).dest, '/index.html');
  }
});

//= openspec/changes/serve-public-swelist/specs/public-swelist/spec.md#requirement-public-boundary
//# Both Swelist URL forms SHALL serve the standalone guide and only its named public assets without session or private data requests.
test('no session or app traffic, including on a controlled returning visit', async t => {
  const { origin, page } = await open(t);
  const requests = [];
  page.on('request', request => requests.push(request.url()));
  for (const returning of [false, true]) {
    if (returning) {
      await page.goto(origin + '/login');
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
      await page.evaluate(() => {
        localStorage.setItem('sb-auth-auth-token', JSON.stringify({
          access_token: 'synthetic', refresh_token: 'synthetic',
          expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'fixture' },
        }));
      });
      await page.context().addCookies([{ name: 'session', value: 'fixture', url: origin }]);
      requests.length = 0;
    }
    for (const path of ['/swelist', '/swelist/']) {
      await page.goto(origin + path);
      await page.reload();
      assert.equal(page.url(), origin + path);
      assert.equal(await page.locator('.command button').count(), 24);
      assert.equal(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)), returning);
    }
    assert.deepEqual(requests.filter(url => !url.startsWith(origin + '/swelist') && url !== media + '.jpg'), []);
  }
});

test('cached scripts recover a reload from a page without the demo anchor', async t => {
  const { origin, page } = await open(t);
  await page.goto(origin + '/swelist');
  await page.goto(origin + '/swelist/#demo');
  await page.waitForFunction(() => document.activeElement.id === 'demo');
  const cached = await page.evaluate(() => performance.getEntriesByType('resource')
    .filter(entry => entry.transferSize === 0).map(entry => new URL(entry.name).pathname));
  assert.ok(cached.includes('/swelist/commands.js'));
  assert.ok(cached.includes('/swelist/site.css'));
  await page.evaluate(() => {
    document.getElementById('demo').removeAttribute('id');
    globalThis.scrollTo(0, 0);
  });
  await page.reload();
  await page.waitForFunction(() => document.activeElement.id === 'demo' && scrollY > 0);
  const target = await page.locator('#demo').boundingBox();
  assert.ok(target.y >= (await page.locator('header').boundingBox()).height);
});

test('guarded links open separately without sending section parameters', async t => {
  const { origin, page } = await open(t);
  await page.goto(origin + '/swelist?ref=readme#apply');
  for (const path of ['/saved-jobs', '/resumegpt', '/profile', '/dashboard']) {
    const link = page.locator('a[href="' + path + '"]').first();
    assert.match(await link.innerText(), /sign-in required, new tab/);
    const [tab] = await Promise.all([page.context().waitForEvent('page'), link.click()]);
    await tab.getByRole('heading', { name: 'Sign in to your account' }).waitFor();
    assert.equal(new URL(tab.url()).pathname, '/login');
    assert.equal(await tab.evaluate(() => document.referrer), '');
    await tab.close();
    assert.equal(new URL(page.url()).hash, '#apply');
  }
});

//= openspec/changes/serve-public-swelist/specs/public-swelist/spec.md#requirement-guide-navigation
//# The guide SHALL preserve section navigation, keyboard access and signed-out command copying.
test('mobile bookmarks, reloads, history and selectable commands', async t => {
  const { origin, page } = await open(t, 320);
  for (const id of anchors) {
    await page.goto(origin + '/swelist#' + id);
    await page.reload();
    await page.waitForFunction(name => document.activeElement.id === name, id);
    const box = await page.locator('#' + id).boundingBox();
    assert.ok(box.y >= 0 && box.y < 800, id);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
    await page.keyboard.press('Tab');
    assert.ok(await page.evaluate(() => document.activeElement !== document.body));
  }
  await page.click('nav button');
  await page.click('nav a[href="#demo"]');
  await page.goBack();
  await page.waitForFunction(() => document.activeElement.id === 'jobgpt');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
  });
  const command = page.locator('.command').first();
  await command.locator('button').click();
  assert.equal(await page.evaluate(() => globalThis.getSelection().toString()), 'pip install swelist');
  assert.match(await page.locator('[role=status]').first().innerText(), /selected/);
});

test('standalone demo and skills links have independent 44px hit areas and keyboard focus', async t => {
  const { origin, page } = await open(t);
  await page.goto(origin + '/swelist#demo');
  const transcript = page.getByRole('link', { name: 'Read the transcript' });
  const mp4 = page.getByRole('link', { name: /Open the video directly/ });
  const skills = page.getByRole('link', { name: /Browse skills on GitHub/ });
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await page.locator('#demo-description a').focus();
    for (const link of [transcript, mp4, skills]) {
      if (link === skills) await page.locator('#skills p a').last().focus();
      await page.keyboard.press('Tab');
      await link.evaluate(a => a.scrollIntoView({ block: 'center' }));
      assert.ok(await link.evaluate(a => {
        const { x, y, width, height } = a.getBoundingClientRect();
        const offsets = [-21, 0, 21];
        return a.matches(':focus-visible') && width >= 44 && height >= 44 &&
          offsets.every(dx => offsets.every(dy =>
            document.elementFromPoint(x + width / 2 + dx, y + height / 2 + dy) === a));
      }), await link.innerText());
    }
  }
});

//= openspec/changes/serve-public-swelist/specs/public-swelist/spec.md#requirement-public-demo
//# The guide SHALL provide the narrated demo with native playback, English captions, a transcript and a direct media link.
test('the demo keeps local captions and a readable transcript without its media host', async t => {
  const { origin, page } = await open(t);
  await page.goto(origin + '/swelist/#demo');
  const video = page.locator('video');
  assert.equal(await video.getAttribute('poster'), media + '.jpg');
  assert.equal(await video.getAttribute('crossorigin'), 'anonymous');
  assert.equal(await video.getAttribute('aria-describedby'), 'demo-description');
  assert.equal(await page.locator('a[href$=".mp4"]').getAttribute('href'), media + '.mp4');
  assert.match((await fetch(origin + '/swelist/demo/which-resume.en.vtt')).headers.get('content-type'), /text\/vtt/);
  assert.ok(await video.evaluate(v => v.paused && !v.autoplay && v.controls));
  await video.evaluate(v => { v.textTracks[0].mode = 'showing'; });
  await page.waitForFunction(() => document.querySelector('track').readyState === 2);
  assert.equal(await video.evaluate(v => v.textTracks[0].cues.length), 22);
  await video.evaluate(v => v.play().catch(() => {}));
  assert.ok(await video.evaluate(v => Boolean(v.error)));
  await page.getByRole('link', { name: 'Read the transcript' }).click();
  assert.match(await page.locator('body').innerText(), /Redis/);
});

// Explicit release check. Keep CI and ordinary builds independent of external services.
if (live) test('anonymous production media plays, seeks and displays local English cues', async t => {
  const { origin, page } = await open(t, 1280, true);
  const response = await fetch(media + '.mp4', { redirect: 'error', headers: { Range: 'bytes=100-199', Origin: origin } });
  assert.equal(response.status, 206);
  assert.equal(response.headers.get('content-range'), 'bytes 100-199/15409433');
  assert.equal(response.headers.get('access-control-allow-origin'), '*');
  assert.match(response.headers.get('content-type'), /video\/mp4/);
  assert.equal((await response.arrayBuffer()).byteLength, 100);
  const requests = [];
  page.on('request', request => {
    if (request.url().startsWith(assets)) requests.push(request);
  });
  for (const path of ['/swelist#demo', '/swelist/#demo']) {
    await page.goto(origin + path);
    const video = page.locator('video');
    await video.evaluate(v => { v.textTracks[0].mode = 'showing'; });
    await video.focus();
    await page.keyboard.press('Space');
    await page.waitForFunction(() => document.querySelector('video').currentTime > 0);
    await video.evaluate(v => { v.currentTime = 61; });
    await page.waitForFunction(() => document.querySelector('video').textTracks[0].activeCues[0]?.text.includes('Redis'));
  }
  assert.ok(requests.some(request => request.url() === media + '.mp4'));
  for (const request of requests) {
    const passive = ['favicon-16.png', 'favicon-32.png', 'favicon.ico', 'apple-touch-icon.png',
      'demo/which-resume.jpg', 'demo/which-resume.mp4'];
    assert.ok(passive.some(file => request.url() === assets + '/' + file), new URL(request.url()).pathname);
    const headers = await request.allHeaders();
    assert.ok(!headers.cookie && !headers.referer && !headers.authorization);
  }
});
