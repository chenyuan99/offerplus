import wasmUrl from '../assets/resume_core.wasm?url';
import { extractDocxBytes } from './resumeDocxCore';

self.addEventListener('message', async (event: MessageEvent<ArrayBuffer>) => {
  try {
    // Fetch only the static application binary, never send document bytes.
    const response = await fetch(wasmUrl);
    if (!response.ok) throw new Error('Could not load the local resume parser.');
    const text = await extractDocxBytes(await response.arrayBuffer(), event.data);
    self.postMessage({ text });
  } catch (cause) {
    self.postMessage({ error: cause instanceof Error ? cause.message : 'Could not read the DOCX file.' });
  }
});
