import { supabase } from '../lib/supabase';
import type { Cooldown } from '../utils/cooldowns';

export async function loadCooldowns(): Promise<Cooldown[]> {
  const { data, error } = await supabase
    .from('employer_cooldowns')
    .select('id,company_name,starts_on,eligible_on,reason,notes,cleared_at')
    .order('starts_on', { ascending: false });
  if (error || !data) throw new Error('Cooldowns unavailable');
  return data;
}
