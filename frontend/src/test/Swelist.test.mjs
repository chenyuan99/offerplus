import { guideFiles } from '../../scripts/export-swelist.mjs';
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  globalThis.getSelection().removeAllRanges();
  document.body.replaceChildren();
});

it('opens and closes the section menu and announces clipboard success or fallback', async () => {
  vi.useFakeTimers();
  document.body.innerHTML = '<nav><button hidden>Menu</button><div id="sections"><a href="#demo">Demo</a></div></nav>'
    + '<section id="demo"><div class="command"><code>pip install swelist</code></div></section>';
  const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Denied'));
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  await import('../../public/swelist/commands.js');
  const menu = document.querySelector('nav button');
  expect(menu.hidden).toBe(false);
  menu.click();
  expect(menu.getAttribute('aria-expanded')).toBe('true');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  expect(document.activeElement).toBe(menu);
  expect(menu.getAttribute('aria-expanded')).toBe('false');
  menu.click();
  document.querySelector('nav a').click();
  globalThis.dispatchEvent(new Event('hashchange'));
  expect(menu.getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement.id).toBe('demo');

  const button = document.querySelector('.command button');
  const feedback = document.querySelector('[role=status]');
  button.click();
  await vi.advanceTimersByTimeAsync(1);
  expect(writeText).toHaveBeenCalledWith('pip install swelist');
  expect(feedback.textContent).toBe('Command copied');
  expect(button.textContent).toBe('Copied');
  expect(button.classList.contains('done')).toBe(true);
  await vi.advanceTimersByTimeAsync(1000);
  button.click();
  await vi.advanceTimersByTimeAsync(1);
  expect(button.textContent).toBe('Copy');
  expect(button.classList.contains('done')).toBe(false);
  expect(feedback.classList.contains('visually-hidden')).toBe(false);
  await vi.advanceTimersByTimeAsync(2000);
  expect(feedback.textContent).toMatch(/selected/);
  expect(globalThis.getSelection().toString()).toBe('pip install swelist');
  await vi.advanceTimersByTimeAsync(1000);
  expect(feedback.textContent).toBe('');
});

it('keeps rapid retries and feedback timers independent for each command', async () => {
  vi.useFakeTimers();
  vi.resetModules();
  document.body.innerHTML = '<nav><button>Menu</button></nav>'
    + '<div class="command"><code>first</code></div><div class="command"><code>second</code></div>';
  let finishFirst;
  const writeText = vi.fn()
    .mockImplementationOnce(() => new Promise(resolve => { finishFirst = resolve; }))
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new Error('Denied'));
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  await import('../../public/swelist/commands.js');
  const [first, second] = document.querySelectorAll('.command button');
  const [a, b] = document.querySelectorAll('[role=status]');
  first.click();
  second.click();
  await vi.advanceTimersByTimeAsync(50);
  first.focus();
  first.click();
  await vi.advanceTimersByTimeAsync(1);
  finishFirst();
  await vi.advanceTimersByTimeAsync(1);
  expect(writeText.mock.calls).toEqual([['first'], ['second'], ['first']]);
  expect(document.activeElement).toBe(first);
  expect(globalThis.getSelection().toString()).toBe('first');
  expect(first.textContent).toBe('Copy');
  expect(a.textContent).toMatch(/selected/);
  expect(b.textContent).toBe('Command copied');
  await vi.advanceTimersByTimeAsync(2950);
  expect(b.textContent).toBe('');
  expect(second.textContent).toBe('Copy');
  expect(a.textContent).toMatch(/selected/);
  await vi.advanceTimersByTimeAsync(50);
  expect(a.textContent).toBe('');
  expect(globalThis.getSelection().toString()).toBe('first');
});

it.each([
  [true, true], [true, false], [false, true], [false, false],
])('only the latest command owns feedback when first succeeds=%s and second succeeds=%s', async (firstOK, secondOK) => {
  vi.useFakeTimers();
  vi.resetModules();
  document.body.innerHTML = '<nav><button>Menu</button></nav>'
    + '<div class="command"><code>pip install swelist</code></div>'
    + '<div class="command"><code>swelist run --role newgrad</code></div>';
  const pending = [];
  const writeText = () => new Promise((resolve, reject) => {
    pending.push(ok => ok ? resolve() : reject(new Error('Denied')));
  });
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  await import('../../public/swelist/commands.js');
  const [first, second] = document.querySelectorAll('.command button');
  const [a, b] = document.querySelectorAll('[role=status]');
  const selected = () => globalThis.getSelection().toString();
  for (const firstFinishesLast of [true, false]) {
    first.focus();
    first.click();
    second.focus();
    second.click();
    const [finishA, finishB] = pending.splice(0);
    setTimeout(finishA, firstFinishesLast ? 750 : 1, firstOK);
    setTimeout(finishB, firstFinishesLast ? 1 : 750, secondOK);
    await vi.advanceTimersByTimeAsync(2);
    expect(a.textContent).toBe('');
    await vi.advanceTimersByTimeAsync(750);
    expect(a.textContent).toBe('');
    expect(b.textContent).toMatch(secondOK ? /copied/ : /selected/);
    expect(selected()).toBe(secondOK ? '' : 'swelist run --role newgrad');
    expect(document.activeElement).toBe(second);
    await vi.advanceTimersByTimeAsync(3000);
    expect(b.textContent).toBe('');
    expect(selected()).toBe(secondOK ? '' : 'swelist run --role newgrad');
    expect(document.activeElement).toBe(second);
  }

  first.click();
  pending.shift()(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(selected()).toBe('pip install swelist');
  second.click();
  expect(a.textContent).toBe('');
  expect(selected()).toBe('');
  pending.shift()(true);
  await vi.advanceTimersByTimeAsync(1);
  expect(b.textContent).toBe('Command copied');
});

it('exports only public files and rejects an unrecognized forwarding block', () => {
  const marker = '<!-- Pages only -->\n<script src="./forward.js"></script>\n<!-- End Pages only -->\n';
  const source = marker + '<a href="https://www.offerplus.io/profile"><img src="./owlffer.svg"></a>';
  const output = guideFiles(path => path === 'docs/index.html' ? source : path);
  expect(output.get('public/swelist/index.html')).toBe('<a href="/profile"><img src="/swelist/owlffer.svg"></a>');
  expect(output.has('public/swelist/demo/which-resume.mp4')).toBe(false);
  expect(output.get('public/swelist/demo/which-resume.en.vtt')).toBe('docs/demo/which-resume.en.vtt');
  expect(output.has('public/swelist/forward.js')).toBe(false);
  expect(output.size).toBe(7);
  expect(() => guideFiles(() => '<main/>')).toThrow(/boundary/);
  expect(() => guideFiles(() => marker + '<script src="./forward.js"></script>')).toThrow(/Unexpected/);
});
