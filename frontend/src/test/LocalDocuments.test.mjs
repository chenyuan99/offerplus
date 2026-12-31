// @vitest-environment node
import { readFileSync } from 'node:fs';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { extractDocxBytes } from '../services/resumeDocxCore';
import { renderDocuments } from '../career/documents';

// Use the same bundled parser without the browser worker boundary, and the
// Node-compatible PDF.js build with a local worker module.
vi.mock('../services/resumeDocx', () => ({
  importDocxInWorker: bytes => extractDocxBytes(Uint8Array.from(readFileSync('src/assets/resume_core.wasm')).buffer, bytes),
}));
vi.mock('pdfjs-dist', async () => {
  const pdf = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdf.GlobalWorkerOptions.workerSrc = import.meta.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs');
  return { getDocument: pdf.getDocument, GlobalWorkerOptions: {} };
});
beforeEach(() => {
  vi.stubGlobal('fetch', async url => {
    const path = url.slice(1);
    if (!path.startsWith('node_modules/@fontsource/') || !path.endsWith('.woff')) throw new Error('Unexpected resource');
    return new Response(readFileSync(path));
  });
});
afterEach(() => vi.unstubAllGlobals());

it('round-trips local PDFs and DOCX files with multiple pages and XML punctuation', async () => {
  const source = ['Résumé & Skills <QA>', ...Array.from({ length: 45 }, (_, i) => 'Role ' + i)].join('\n');
  const result = await renderDocuments(source);
  expect(result.problems).toEqual([]);
  expect(result.pages).toHaveLength(2);
  expect(result.pages.flat().join('\n')).toBe(source);
  expect((await result.pdf.text()).slice(0, 5)).toBe('%PDF-');
  expect((await result.docx.text()).slice(0, 2)).toBe('PK');
});

it('fails clearly for characters missing from all bundled fonts', async () => {
  await expect(renderDocuments('Unsupported 😀')).rejects.toThrow('No local font');
});
