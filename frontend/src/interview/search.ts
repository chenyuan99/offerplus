import type { Problem } from './content';

type Engine = {
  memory: WebAssembly.Memory;
  buffer: () => number;
  search: (count: number, queryStart: number, end: number) => number;
};

let engine: Engine | undefined;
let warming: Promise<void> | undefined;

async function initialize() {
  const { searchWasm } = await import('./searchWasm');
  if (!searchWasm) return;
  const bytes = Uint8Array.from(atob(searchWasm), c => c.codePointAt(0) ?? 0);
  const { instance } = await WebAssembly.instantiate(bytes);
  engine = instance.exports as unknown as Engine;
}

export function warmSearch(): Promise<void> {
  warming ??= initialize().catch(() => { engine = undefined; });
  return warming;
}

// Store the public document index once per list. Queries are overwritten on
// every call and never leave the browser.
function index(items: readonly Problem[]) {
  const rows = items.map(item =>
    [item.title, item.topic, item.prompt].join(' ').toLowerCase().replace(/\s+/g, ' '));
  return { items, rows, text: rows.join('\n'), loaded: false };
}

let current: ReturnType<typeof index> | undefined;

// Index one UTF-16 unit at a time so astral characters occupy the same two
// cells as they do in JavaScript substring searches.
function write(buffer: Uint16Array, start: number, value: string) {
  for (let i = 0; i < value.length; i++) buffer[start + i] = value[i].codePointAt(0) ?? 0;
}

function matchLocal(wasm: Engine, data: ReturnType<typeof index>, query: string) {
  const count = data.rows.length;
  const start = count + data.text.length;
  const end = start + query.length;
  if (end > 32768) return;
  const buffer = new Uint16Array(wasm.memory.buffer, wasm.buffer(), end);
  if (!data.loaded) {
    write(buffer, count, data.text);
    data.loaded = true;
  }
  write(buffer, start, query);
  if (wasm.search(count, start, end) === count) {
    return data.items.filter((_, i) => buffer[i] === 1);
  }
}

//= openspec/changes/add-interview-hub/specs/interview-hub/spec.md#requirement-local-search
//# Search SHALL give the same results with or without WebAssembly.
export function searchProblems(query: string, items: readonly Problem[]): Problem[] {
  const normalized = query.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!normalized || !items.length) return [...items];
  if (current?.items !== items) current = index(items);
  const data = current;
  if (engine) {
    try {
      const results = matchLocal(engine, data, normalized);
      if (results) return results;
    } catch {
      engine = undefined;
    }
  }
  const tokens = normalized.split(' ');
  return items.filter((_, i) => tokens.every(token => data.rows[i].includes(token)));
}
