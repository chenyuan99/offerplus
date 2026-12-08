import parserAsset from '../assets/resume_core.wasm?url&inline';
import { extractDocxBytes } from './resumeDocxCore';

// Vite bundles the checked-in binary with this lazy worker. It cannot be
// supplied by the document, the message sender or a separate network response.
const assetPrefix = 'data:application/wasm;base64,';

function bundledParser(): ArrayBuffer {
  if (!parserAsset.startsWith(assetPrefix)) throw new Error('Invalid bundled resume parser.');
  return Uint8Array.from(atob(parserAsset.slice(assetPrefix.length)), char => char.codePointAt(0) ?? 0).buffer;
}

self.addEventListener('message', async (event: MessageEvent<unknown>) => {
  // A dedicated worker's owning document sends originless messages; reject
  // any other origin except the worker's own origin.
  if (event.origin !== self.location.origin && event.origin !== '') return;
  if (!(event.data instanceof ArrayBuffer)) return;
  try {
    const text = await extractDocxBytes(bundledParser(), event.data);
    self.postMessage({ text });
  } catch (cause) {
    self.postMessage({ error: cause instanceof Error ? cause.message : 'Could not read the DOCX file.' });
  }
});
