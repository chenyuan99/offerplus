import { createClient } from '@supabase/supabase-js';
import { expect, it, vi } from 'vitest';
import { ImportSession } from '../referrals/importSession';

function fixture() {
  const owner = crypto.randomUUID();
  const marker = crypto.randomUUID();
  const email = `${marker}@example.invalid`;
  const source = `## Example Robotics\nEmail: ${email}\nNotes: private-${marker}\n![photo](https://example.invalid/photo)\n## Other\n微信：skipped-${marker}`;
  const transport = vi.fn(async (_url: RequestInfo | URL, _options?: RequestInit) =>
    new Response(null, { status: 204 }));
  const client = createClient('https://storage.example.invalid', 'synthetic', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: transport },
  });
  const session = new ImportSession(client);
  session.changeAccount(owner);
  return { session, transport, owner, email, source, marker };
}

//= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-clean-checkout
//# The public build SHALL use only synthetic referral fixtures and require no private checkout or credentials.
//= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-local-preview
//# The importer SHALL preview selected Markdown locally without following embedded links and clear the preview on cancel or identity change.
it('uses synthetic Markdown in memory and discards it on cancel or account change', async () => {
  const { session, transport, source } = fixture();
  expect(session.preview(source)).toBe(2);
  session.cancel();
  expect(session.contact(0)).toBeUndefined();
  session.preview(source);
  globalThis.dispatchEvent(new Event('pagehide'));
  expect(session.contact(0)).toBeUndefined();
  session.preview(source);
  session.changeAccount(crypto.randomUUID());
  await expect(session.confirm([0])).rejects.toThrow('Selection expired');
  session.changeAccount();
  expect(() => session.preview(source)).toThrow('Sign in first');
  expect(transport).not.toHaveBeenCalled();
});

//= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-selective-save
//# The importer SHALL persist only selected fields for the current owner and avoid duplicate rows on retry.
it('uses the real Supabase request builder and retries only the selected record', async () => {
  const { session, transport, source, owner, email, marker } = fixture();
  session.preview(source);
  transport.mockRejectedValueOnce(new Error('Lost acknowledgement ' + marker));
  await expect(session.confirm([0])).rejects.toThrow(/^Import could not be confirmed$/);
  await session.confirm([0, 0]);
  expect(transport).toHaveBeenCalledTimes(2);
  for (const [url, options] of transport.mock.calls) {
    const target = new URL(String(url));
    expect(target.origin + target.pathname).toBe('https://storage.example.invalid/rest/v1/referral_contacts');
    expect(target.searchParams.get('on_conflict')).toBe('user_id,employer,channel,contact_value');
    expect(target.href).not.toContain(marker);
    expect(new Headers(options?.headers).get('prefer')).toContain('resolution=ignore-duplicates');
    expect(JSON.parse(String(options?.body))).toEqual([
      { user_id: owner, employer: 'Example Robotics', channel: 'email', contact_value: email },
    ]);
  }
  expect(session.contact(0)).toBeUndefined();
});

//= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-session-and-deletion
//# The manager SHALL clear session data on exit and remove only the confirmed contact and its linked requests.
it('requires confirmation to delete and scopes the deletion to the signed-in owner', async () => {
  const { session, transport, source, owner } = fixture();
  const id = crypto.randomUUID();
  session.preview(source);
  await session.deleteContact(id, false);
  expect(transport).not.toHaveBeenCalled();
  await session.deleteContact(id, true);
  const [url, options] = transport.mock.calls[0];
  expect(options?.method).toBe('DELETE');
  const params = new URL(String(url)).searchParams;
  expect(params.get('id')).toBe('eq.' + id);
  expect(params.get('user_id')).toBe('eq.' + owner);
  session.changeAccount();
  expect(session.contact(0)).toBeUndefined();
  expect(session.preview.bind(session, source)).toThrow('Sign in first');
});

//= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-external-access
//# Referral data SHALL stay out of extension, MCP, AI and automatic messaging flows.
it('reading and copying a draft do not send contact details or trigger enrichment', async () => {
  const { session, transport, source, email } = fixture();
  const writeText = vi.fn();
  session.preview(source);
  expect(session.contact(0)?.contact_value).toBe(email);
  await session.copyDraft(0, { writeText });
  expect(writeText).toHaveBeenCalledWith('Would you be open to referring me for a role at Example Robotics?');
  expect(transport).not.toHaveBeenCalled();
});
