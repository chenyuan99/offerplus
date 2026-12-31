import { strToU8, zipSync } from 'fflate';
import { expect, it, vi } from 'vitest';
import { maxOriginalBytes, submissionArgs, validOriginal } from '../../../supabase/functions/_shared/submission';

const receipt = {
  confirm: true, version_id: crypto.randomUUID(), idempotency_key: crypto.randomUUID(),
  occurred_on: '2024-02-29', method: 'portal', requisition: 'backend-1',
};
const pdf = {
  file_name: 'resume.pdf', file_base64: btoa('%PDF-1.7\n%%EOF\n'), sha256: 'AB'.repeat(32),
};

it('accepts a confirmed receipt with or without a complete original file', () => {
  expect(submissionArgs(receipt)).toEqual({
    p_version: receipt.version_id, p_key: receipt.idempotency_key, p_confirm: true,
    p_date: receipt.occurred_on, p_method: receipt.method, p_requisition: receipt.requisition,
  });
  expect(submissionArgs({ ...receipt, ...pdf })).toMatchObject({
    p_filename: pdf.file_name, p_base64: pdf.file_base64, p_sha256: pdf.sha256.toLowerCase(),
  });
});

it('rejects missing consent, unrecognized fields, invalid dates and partial files', () => {
  for (const body of [null, [], 'receipt', {}, ...[
    { confirm: false }, { user_id: 'other' }, { version_id: 'unknown' }, { idempotency_key: null },
    { occurred_on: '2025-02-29' }, { occurred_on: '2025-13-01' }, { occurred_on: '2999-01-01' },
    { occurred_on: 'today' }, { method: ' ' }, { requisition: 'x'.repeat(201) },
    { file_name: pdf.file_name }, { sha256: pdf.sha256 }, { ...pdf, sha256: 'invalid' },
    { ...pdf, file_base64: '???' }, { ...pdf, file_base64: btoa('plain text') },
  ].map(patch => ({ ...receipt, ...patch }))]) {
    expect(submissionArgs(body)).toBeNull();
  }
});

it('checks file names, signature, end marker and upload ceiling independently', () => {
  const bytes = strToU8('%PDF-2.0\n%%EOF');
  for (const name of ['../resume.pdf', ' resume.pdf', 'bad\n.pdf', 'x'.repeat(260) + '.pdf', 'file.txt']) {
    expect(validOriginal(name, bytes)).toBe(false);
  }
  expect(validOriginal('resume.pdf', new Uint8Array())).toBe(false);
  expect(validOriginal('resume.pdf', new Uint8Array(maxOriginalBytes + 1))).toBe(false);
  expect(validOriginal('resume.pdf', strToU8('%PDF-1.7\ntruncated'))).toBe(false);
  expect(validOriginal('resume.PDF', bytes)).toBe(true);
});

it('requires both Word entries and rejects truncated or inconsistent ZIP directories', () => {
  const types = { '[Content_Types].xml': strToU8('<Types/>') };
  const file = zipSync({ ...types, 'word/document.xml': strToU8('<document/>') });
  const valid = (bytes: Uint8Array) => validOriginal('resume.docx', bytes);
  expect(valid(file)).toBe(true);
  expect(valid(zipSync(types))).toBe(false);
  expect(valid(file.subarray(0, -1))).toBe(false);
  const mismatched = file.slice();
  mismatched[30] ^= 1;
  expect(valid(mismatched)).toBe(false);
  const damaged = file.slice();
  damaged[0] = 0;
  expect(valid(damaged)).toBe(false);
});

it('validates snapshot consent before writing and scopes the record to the caller', async () => {
  const { saveVersion } = await import('../../../supabase/functions/agent-api/submission');
  const request = vi.fn();
  const snapshot = { name: 'Profile', resume_text: 'Text', confirm: true };
  for (const invalid of [null, { ...snapshot, user_id: 'other' }, { ...snapshot, name: ' ' },
    { ...snapshot, resume_text: 'x'.repeat(20001) }, { ...snapshot, confirm: false }]) {
    await expect(saveVersion({ request }, 'viewer', invalid)).rejects.toMatchObject({ status: 400 });
  }
  expect(request).not.toHaveBeenCalled();
  request.mockResolvedValueOnce(new Response(null, { status: 500 }))
    .mockResolvedValueOnce(Response.json([{ id: 'saved' }]));
  await expect(saveVersion({ request }, 'viewer', snapshot)).rejects.toMatchObject({ status: 502 });
  expect(await saveVersion({ request }, 'viewer', snapshot)).toEqual({ id: 'saved' });
  expect(request).toHaveBeenLastCalledWith('/resume_versions?select=id,name', {
    method: 'POST', body: { name: 'Profile', resume_text: 'Text', user_id: 'viewer' },
  });
});

it('distinguishes receipt conflicts from unavailable applications and keeps retry identity', async () => {
  const { submission } = await import('../../../supabase/functions/agent-api/submission');
  const request = vi.fn();
  await expect(submission({ request }, 'reader', 7, {})).rejects.toMatchObject({ status: 400 });
  expect(request).not.toHaveBeenCalled();
  for (const [upstream, status] of [[409, 409], [400, 400], [500, 502], [200, 404]]) {
    request.mockResolvedValueOnce(Response.json(null, { status: upstream }));
    await expect(submission({ request }, 'reader', 7, receipt)).rejects.toMatchObject({ status });
  }
  for (const [url, options] of request.mock.calls) {
    expect(url).toBe('/rpc/record_resume_submission');
    expect(options.body).toMatchObject({ p_owner: 'reader', p_application: 7, p_key: receipt.idempotency_key });
  }
  request.mockResolvedValueOnce(Response.json({ id: 1 }));
  expect(await submission({ request }, 'reader', 7)).toEqual({ id: 1 });
  expect(request).toHaveBeenLastCalledWith('/rpc/get_resume_submission', {
    method: 'POST', body: { p_owner: 'reader', p_application: 7 },
  });
});
