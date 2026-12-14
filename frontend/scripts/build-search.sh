#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
toolchain=1.91.1
rustup toolchain install "$toolchain" --profile minimal --target wasm32-unknown-unknown
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
rustc "+$toolchain" --edition=2021 --crate-type=cdylib --target wasm32-unknown-unknown \
  -C opt-level=s -C panic=abort -C strip=symbols -C codegen-units=1 \
  scripts/interview-search.rs -o "$work/search.wasm"
node --input-type=module - "$work/search.wasm" <<'JS'
import { readFileSync, writeFileSync } from 'node:fs';
const bytes = readFileSync(process.argv[2]);
const { instance } = await WebAssembly.instantiate(bytes);
const { memory, buffer, search } = instance.exports;
const cells = new Uint16Array(memory.buffer, buffer(), 32768);
cells.set([0, 0, 97, 10, 98, 98]);
if (search(2, 5, 6) !== 2 || cells[0] !== 0 || cells[1] !== 1) throw new Error('Search smoke test failed');
writeFileSync('src/interview/searchWasm.ts', `export const searchWasm = '${bytes.toString('base64')}';\n`);
JS
