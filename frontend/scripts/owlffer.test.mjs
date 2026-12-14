import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { build } from 'vite';

//= openspec/changes/introduce-owlffer-motion/specs/mascot-motion/spec.md#requirement-local-expressions
//# Both renderers SHALL provide calm, curious, wink, discovery, hello and celebration without remote assets or accessibility announcements.
//= openspec/changes/introduce-owlffer-motion/specs/mascot-motion/spec.md#requirement-finite-playback
//# Owl’ffer SHALL play at most one 3.2 second pass per appearance and remain still when motion is reduced or disabled.
//= openspec/changes/expand-owlffer-motion/specs/extended-motion/spec.md#requirement-additional-expressions
//# React and SwiftUI SHALL render searching, waiting, mail, encouragement and accepted as local decorative poses with finite playback and a reduced-motion still.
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
  const poses = page.locator('[data-owlffer]');
  await poses.first().waitFor();
  const props = ['.owl-wing', '.owl-lens', '.owl-glass', '.owl-envelope', '.owl-heart', '.owl-cap'];
  const playback = await poses.evaluateAll((elements, selectors) => elements.map((el, index) => ({
    moving: el.querySelector(selectors[index])?.getAnimations().length,
    timings: el.getAnimations({ subtree: true }).map(animation => {
      const { duration, iterations } = animation.effect.getTiming();
      return [duration, iterations];
    }),
  })), props);
  assert.equal(playback.length, props.length);
  for (const pose of playback) {
    assert.equal(pose.moving, 1);
    for (const pair of pose.timings) assert.deepEqual(pair, [3200, 1]);
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(() => document.getAnimations().length === 0);
  assert.equal(await poses.count(), props.length);
  for (const selector of props) assert.ok(await page.locator(selector).first().isVisible());
});
