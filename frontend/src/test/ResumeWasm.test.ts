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

  it('extracts only one representation of alternate Word content', async () => {
    const alternate = Buffer.from('UEsDBBQAAAAIABGth12PtVVZxQAAAH4BAAARAAAAd29yZC9kb2N1bWVudC54bWydkD1uwzAMha9ieG8YdOggOAaKAD1AbiDLjC1EFFWKhpLbxxaSZulQdHkAf96HR3bFjOwWwqjNlULMphzaWTUZgOxmJJt3nDCuszMLWV1LmaCwjEnYYc4+ThTgfb//ALI+tg8Mub9wyMplSW+OKVn1gw9eb5XV9l0xA4+3viNnPoOiRKt45Khr1No8zuwdNif8XrxgPrSlmtImson2pyVrg3HyEVE62FqbStV1EX4wlfhlQxisu/wH8/LCr4HheQ68Pt7fAVBLAQIUAxQAAAAIABGth12PtVVZxQAAAH4BAAARAAAAAAAAAAAAAACAAQAAAAB3b3JkL2RvY3VtZW50LnhtbFBLBQYAAAAAAQABAD8AAAD0AAAAAAA=', 'base64');
    expect(await extractDocxBytes(Uint8Array.from(wasm).buffer, Uint8Array.from(alternate).buffer))
      .toBe('Rust engineer');
  });

  it('rejects invalid document input', async () => {
    await expect(extractDocxBytes(Uint8Array.from(wasm).buffer, new Uint8Array([1, 2, 3]).buffer))
      .rejects.toThrow('Invalid DOCX');
  });
});
