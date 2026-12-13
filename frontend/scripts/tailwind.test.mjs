import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import config from '../postcss.config.js';

test('PostCSS compiles the application stylesheet and migrated utilities', async () => {
  const plugins = await Promise.all(Object.entries(config.plugins).map(async ([name, options]) => {
    const { default: plugin } = await import(name);
    return plugin(options);
  }));
  const from = fileURLToPath(new URL('../src/index.css', import.meta.url));
  const source = await readFile(from, 'utf8');
  const { css } = await postcss(plugins).process(source, { from });
  assert.doesNotMatch(css, /@(?:import ['"]tailwindcss|tailwind)\b/);
  for (const selector of ['.flex', '.shrink-0', '.grow', '.shadow-xs', '.outline-hidden', '.bg-black\\/50', '.backdrop\\:bg-gray-600\\/50::backdrop']) {
    assert.ok(css.includes(`${selector} {`), `Missing generated utility: ${selector}`);
  }
});

//= openspec/changes/add-dark-mode/specs/theme-preferences/spec.md#requirement-consistent-dark-appearance
//# The system SHALL apply the resolved dark appearance to common navigation, page surfaces, cards, forms, typography, tables, alerts, and statuses while preserving readable foreground and background contrast.
test('dark palette covers shared surfaces, controls and semantic statuses with readable contrast', async () => {
  const file = new URL('../src/styles/theme.css', import.meta.url);
  const source = await readFile(file, 'utf8');
  const tree = postcss.parse(source);
  const root = tree.nodes.find(node => node.type === 'rule' && node.selector === 'html[data-theme="dark"]');
  const tokens = Object.fromEntries(root.nodes.filter(node => node.type === 'decl').map(node => [node.prop, node.value]));
  const luminance = color => {
    const channels = color.slice(1).match(/.{2}/g).map(pair => Number.parseInt(pair, 16) / 255);
    const linear = channels.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
  };
  const contrast = (foreground, background) => {
    const a = luminance(foreground), b = luminance(background);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  };
  for (const foreground of ['--op-text', '--op-secondary', '--op-muted', '--op-accent']) {
    for (const background of ['--op-page', '--op-surface', '--op-subtle', '--op-muted-surface']) {
      assert.ok(contrast(tokens[foreground], tokens[background]) >= 4.5, `${foreground} on ${background}`);
    }
  }
  const pairs = [
    ['#a3caff', '#1b3454'], ['#a8e5bc', '#17392f'], ['#ffc0c9', '#472832'],
    ['#f8d78c', '#45371f'], ['#d8bcff', '#392c54'], ['#ffffff', '#861F41'],
  ];
  for (const [foreground, background] of pairs) assert.ok(contrast(foreground, background) >= 4.5);
  for (const selector of ['.bg-white', '.bg-gray-100', '.text-gray-900', '.border-gray-300', '.divide-gray-200', 'textarea', 'select', '.bg-green-100', '.bg-red-50']) {
    assert.ok(source.includes(selector), `Missing dark theme coverage: ${selector}`);
  }
  assert.equal(tokens['color-scheme'], 'dark');
});

//= openspec/changes/add-dark-mode/specs/theme-preferences/spec.md#requirement-system-preference-and-first-paint
//# The system SHALL resolve the stored theme or the operating system color scheme before the application first renders and react to system changes only in System mode.
test('HTML resolves the stored theme before loading the application module', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const { runInNewContext } = await import('node:vm');
  const lowerHtml = html.toLowerCase();
  const start = lowerHtml.indexOf('<script>');
  const end = lowerHtml.indexOf('</script>', start);
  assert.ok(start >= 0 && end > start);
  const earlyScript = html.slice(start + '<script>'.length, end);
  assert.ok(earlyScript);
  assert.ok(html.indexOf(earlyScript) < html.indexOf('src="/src/main.tsx"'));
  for (const [saved, systemDark, expected] of [['dark', false, 'dark'], ['light', true, 'light'], ['system', true, 'dark'], [null, false, 'light'], ['invalid', true, 'dark']]) {
    const dataset = {};
    runInNewContext(earlyScript, {
      document: { documentElement: { dataset } },
      localStorage: { getItem: () => saved },
      window: { matchMedia: () => ({ matches: systemDark }) },
    });
    assert.equal(dataset.theme, expected);
  }
  const dataset = {};
  runInNewContext(earlyScript, {
    document: { documentElement: { dataset } },
    localStorage: { getItem: () => { throw new Error('Storage blocked'); } },
    window: { matchMedia: () => ({ matches: true }) },
  });
  assert.equal(dataset.theme, 'dark');
});
