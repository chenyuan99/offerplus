// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { extractDocxBytes } from '../services/resumeDocxCore';

const wasm = readFileSync('src/assets/resume_core.wasm');
const fixture = Buffer.from("UEsDBBQAAAAIAMOrh11UbCLAjQAAAMgAAAARAAAAd29yZC9kb2N1bWVudC54bWyzKbdKyU8uzU3NK1GoyM3JK7Yqt1XKKCkpsNLXL07OSM1NLNbLL0jNA8ql5RflJpYAuUXp+uX5RSkFRfnJqcXFmXnpuTn6RgYGZvq5iZl5SnY25VZJ+SmVILoARBSBiBI7r8SyRAW1xNwCa4Wg0uISG32QIIgsApMF6Oqfbl/6fEU3FmX6MPP1EW63AwBQSwECFAMUAAAACADDq4ddVGwiwI0AAADIAAAAEQAAAAAAAAAAAAAAgAEAAAAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAEAAQA/AAAAvAAAAAAA", 'base64');

describe('Rust/WASM resume extraction', () => {
  it('reads a real compressed DOCX locally with Unicode and entity text', async () => {
    expect(await extractDocxBytes(Uint8Array.from(wasm).buffer, Uint8Array.from(fixture).buffer))
      .toBe('Java & Rust\n工程');
  });

  it('rejects invalid document input', async () => {
    await expect(extractDocxBytes(Uint8Array.from(wasm).buffer, new Uint8Array([1, 2, 3]).buffer))
      .rejects.toThrow('Invalid DOCX');
  });
});
