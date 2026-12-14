// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { problems } from '../interview/content';

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

const items = [
  { ...problems[0], title: 'Réplicas A', topic: 'coding' as const, prompt: 'Track\nload 🚀' },
  { ...problems[1], title: 'Rollup', topic: 'sql' as const, prompt: 'Track delayed replicas' },
];
const cases = ['', '  ', 'Track', '  RÉPLICAS\t  load  ', 'SQL track', '🚀', 'missing'];
const expected = [items, items, items, [items[0]], [items[1]], [items[0]], []];

//= openspec/changes/add-interview-hub/specs/interview-hub/spec.md#requirement-local-search
//# Search SHALL give the same results with or without WebAssembly.
it('uses the compiled Rust matcher and agrees with the pre-warm fallback', async () => {
  const instantiate = vi.spyOn(WebAssembly, 'instantiate');
  const { searchProblems, warmSearch } = await import('../interview/search');
  const results = () => cases.map(q => searchProblems(q, items));
  expect(results()).toEqual(expected);
  await Promise.all([warmSearch(), warmSearch()]);
  expect(instantiate).toHaveBeenCalledTimes(1);
  const { instance } = await instantiate.mock.results[0].value;
  const { memory, buffer } = instance.exports;
  expect(results()).toEqual(expected);
  expect(searchProblems('sql', items)).toEqual([items[1]]);
  expect([...new Uint16Array(memory.buffer, buffer(), 2)]).toEqual([0, 1]);
  expect(searchProblems('coding', [...items].reverse())).toEqual([items[0]]);
  expect(searchProblems('x'.repeat(32769), items)).toEqual([]);
  expect(searchProblems('track', [])).toEqual([]);
});

it('still searches when browser policy blocks WebAssembly', async () => {
  const blocked = vi.spyOn(WebAssembly, 'instantiate').mockRejectedValue(new Error('blocked'));
  const { searchProblems, warmSearch } = await import('../interview/search');
  await warmSearch();
  expect(blocked).toHaveBeenCalledOnce();
  expect(cases.map(q => searchProblems(q, items))).toEqual(expected);
});
