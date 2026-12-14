import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { build } from 'vite';

//= openspec/changes/introduce-owlffer-motion/specs/mascot-motion/spec.md#requirement-local-expressions
//# Both renderers SHALL provide calm, curious, wink, discovery, hello and celebration without remote assets or accessibility announcements.
//= openspec/changes/introduce-owlffer-motion/specs/mascot-motion/spec.md#requirement-finite-playback
//# Owl’ffer SHALL play at most one 3.2 second pass per appearance and remain still when motion is reduced or disabled.
test('the mascot plays once and immediately honors reduced motion', async t => {
  const entry = 'scripts/owlffer.fixture.tsx';
  const output = await build({
    configFile: false, logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' },
    build: { write: false, lib: { entry, name: 'Preview', formats: ['iife'] } },
  });
  const { output: files } = [output].flat()[0];
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: 'no-preference' });
  await page.addStyleTag({ content: files.find(file => file.fileName.endsWith('.css')).source });
  await page.addScriptTag({ content: files.find(file => file.type === 'chunk').code });
  await page.locator('[data-owlffer]').waitFor();
  const timings = await page.evaluate(() => document.getAnimations().map(a => {
    const { duration, iterations } = a.effect.getTiming();
    return [duration, iterations];
  }));
  assert.ok(timings.length > 0);
  for (const pair of timings) assert.deepEqual(pair, [3200, 1]);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(() => document.getAnimations().length === 0);
  assert.ok(await page.locator('[data-owlffer]').isVisible());
});
