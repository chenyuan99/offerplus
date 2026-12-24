import { supabase } from '../lib/supabase';
import { emptyLibrary, reviewLibrary, type Library } from '../../../supabase/functions/_shared/career';
export * from '../../../supabase/functions/_shared/career';

export type Revision = { content: Library; revision: number };
export async function loadLibrary(owner: string): Promise<Revision> {
  const { data, error } = await supabase
    .from('career_libraries')
    .select('content,revision')
    .eq('user_id', owner)
    .maybeSingle();
  if (error) throw new Error('Could not open your library.');
  return data
    ? { content: reviewLibrary(data.content), revision: data.revision }
    : { content: emptyLibrary, revision: 0 };
}
export async function persist(owner: string, revision: number, value: Library) {
  const content = reviewLibrary(value);
  const table = supabase.from('career_libraries');
  const row = { content, revision: revision + 1 };
  const result = revision
    ? table.update(row).eq('user_id', owner).eq('revision', revision)
    : table.insert({ ...row, user_id: owner });
  const { error } = await result.select('revision').single();
  if (error) throw new Error('Save failed. Reopen to check for newer changes.');
  return row;
}
