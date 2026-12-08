interface ResumeCore extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  input_buffer: (length: number) => number;
  extract: () => number;
  output_buffer: () => number;
}

// The ZIP dependency includes unused wasm-bindgen descriptor exports from its
// optional randomness support. The read-only extractor never calls them.
// Trap instead of silently emulating any unsupported host functionality.
function unsupportedImport(): never {
  throw new Error('Unsupported resume parser operation.');
}

export async function extractDocxBytes(wasm: ArrayBuffer, document: ArrayBuffer): Promise<string> {
  const { instance } = await WebAssembly.instantiate(wasm, {
    __wbindgen_placeholder__: { __wbindgen_describe: unsupportedImport },
    __wbindgen_externref_xform__: {
      __wbindgen_externref_table_grow: unsupportedImport,
      __wbindgen_externref_table_set_null: unsupportedImport,
    },
  });
  const core = instance.exports as ResumeCore;
  const pointer = core.input_buffer(document.byteLength);
  if (!pointer) throw new Error('Choose a non-empty DOCX file up to 5 MB.');
  new Uint8Array(core.memory.buffer, pointer, document.byteLength).set(new Uint8Array(document));
  const length = core.extract();
  const result = new TextDecoder().decode(new Uint8Array(core.memory.buffer, core.output_buffer(), Math.abs(length)));
  if (length <= 0) throw new Error(result || 'No extractable resume text.');
  return result;
}

