import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { preview } from 'vite';

//= openspec/changes/showcase-owlffer/specs/mascot-gallery/spec.md#requirement-public-gallery
//# The website SHALL expose all eleven numbered expressions and the Chrome save nod at /owlffer without requiring sign-in.
//= openspec/changes/showcase-owlffer/specs/mascot-gallery/spec.md#requirement-preview-controls
//# The gallery SHALL keep thumbnails still, allow replay and still previews of the selected expression, and honor reduced motion.
test('phone visitors can browse Owl’ffer by keyboard with or without motion', async t => {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({
    baseURL: server.resolvedUrls.local[0],
    reducedMotion: 'no-preference',
    viewport: { width: 320, height: 640 },
  });
  await page.goto('/');
  await page.getByRole('link', { name: 'Meet Owl’ffer' }).click();
  await page.waitForURL('**/owlffer');
  await page.locator('figure [data-owlffer="searching"]').waitFor();
  const expressions = page.getByRole('group', { name: 'Choose an expression' });
  assert.equal(await expressions.getByRole('radio').count(), 12);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  await page.getByRole('radio', { name: 'Searching' }).focus();
  await page.keyboard.press('ArrowRight');
  await page.locator('figure [data-owlffer="waiting"]').waitFor();
  assert.equal(new URL(page.url()).searchParams.get('pose'), 'waiting');
  await page.getByRole('button', { name: 'Replay' }).click();
  await page.waitForFunction(() => document.querySelector('figure').getAnimations({ subtree: true }).length > 0);
  assert.equal(await page.evaluate(() => document.querySelector('fieldset').getAnimations({ subtree: true }).length), 0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByText('Reduced motion is on').waitFor();
  // Selection follows the router commit. Check the radio after the preview updates.
  const accepted = page.getByRole('radio', { name: 'Accepted' });
  await accepted.click();
  await page.locator('figure [data-owlffer="accepted"]').waitFor();
  assert.ok(await accepted.isChecked());
  assert.equal(new URL(page.url()).searchParams.get('pose'), 'accepted');
  // The site theme also transitions button and focus colors. Check every owl directly.
  const moving = await page.locator('[data-owlffer]').evaluateAll(poses =>
    poses.filter(svg => svg.getAnimations({ subtree: true }).length > 0).map(svg => svg.dataset.owlffer),
  );
  assert.deepEqual(moving, []);
  assert.equal(await page.getByRole('button', { name: 'Replay' }).isVisible(), false);
});
