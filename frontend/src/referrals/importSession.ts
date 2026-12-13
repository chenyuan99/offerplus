import type { SupabaseClient } from '@supabase/supabase-js';

type Contact = Readonly<{ employer: string; channel: string; contact_value: string }>;

// Plain text only. No Markdown rendering, link resolution or remote enrichment.
//= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-local-preview
//# The importer SHALL preview selected Markdown locally without following embedded links and clear the preview on cancel or identity change.
function parseContacts(markdown: string): Contact[] {
  const contacts: Contact[] = [];
  let employer = '';
  for (const line of markdown.split(/\r?\n/)) {
    if (line.startsWith('#')) {
      employer = line.replace(/^#+/, '').trim();
      continue;
    }
    const field = /^(?:[-*] )?(email|邮箱|wechat|微信)[:：](.+)$/i.exec(line.trim());
    if (!employer || !field) continue;
    const channel = ['email', '邮箱'].includes(field[1].toLowerCase()) ? 'email' : 'wechat';
    const value = field[2].trim();
    if (value && !/\s/.test(value)) {
      contacts.push(Object.freeze({ employer, channel, contact_value: value }));
    }
  }
  return contacts;
}

// Isolated import boundary. No application route or background sync.
export class ImportSession {
  private owner?: string;
  private records: Contact[] = [];

  constructor(private readonly client: Pick<SupabaseClient, 'from'>) {}

  //= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-session-and-deletion
  //# The manager SHALL clear session data on exit and remove only the confirmed contact and its linked requests.
  changeAccount(id?: string) {
    if (id !== this.owner) this.cancel();
    this.owner = id;
  }

  readonly cancel = () => {
    globalThis.removeEventListener('pagehide', this.cancel);
    this.records = [];
  };

  preview(markdown: string) {
    if (!this.owner) throw new Error('Sign in first');
    this.records = parseContacts(markdown);
    globalThis.addEventListener('pagehide', this.cancel, { once: true });
    return this.records.length;
  }

  contact(index: number) {
    return this.records[index];
  }

  //= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-external-access
  //# Referral data SHALL stay out of extension, MCP, AI and automatic messaging flows.
  async copyDraft(index: number, clipboard: Pick<Clipboard, 'writeText'>) {
    const row = this.contact(index);
    if (!row) throw new Error('Contact unavailable');
    await clipboard.writeText(`Would you be open to referring me for a role at ${row.employer}?`);
  }

  //= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-selective-save
  //# The importer SHALL persist only selected fields for the current owner and avoid duplicate rows on retry.
  async confirm(indices: readonly number[]) {
    if (!this.owner || !indices.length) throw new Error('Select contacts first');
    const snapshot = this.records;
    const rows = Array.from(new Set(indices), index => {
      const contact = snapshot[index];
      if (!contact) throw new Error('Selection expired');
      return { user_id: this.owner, ...contact };
    });
    // Bind the owner even if the active token changes in flight. RLS checks it.
    const { error } = await this.client.from('referral_contacts').upsert(rows, {
      onConflict: 'user_id,employer,channel,contact_value',
      ignoreDuplicates: true,
    });
    if (error) throw new Error('Import could not be confirmed');
    if (this.records === snapshot) this.cancel();
  }

  async deleteContact(id: string, confirmed: boolean) {
    if (!this.owner || !confirmed) return;
    const { error } = await this.client.from('referral_contacts').delete()
      .eq('id', id).eq('user_id', this.owner);
    if (error) throw new Error('Could not delete contact');
  }
}
