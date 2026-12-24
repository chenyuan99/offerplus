import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { button, input } from './ui';

//= openspec/changes/connect-career-workflows/specs/career-workflows/spec.md#requirement-application-workflow
//# The dashboard SHALL connect draft choice, tailoring, context, JobGPT tasks and confirmed outcome counts.
export function CaptureResume({ select }: Readonly<{ select: (id: string) => void }>) {
  const [versions, setVersions] = useState<{ id: string; name: string }[]>();
  const [error, setError] = useState(false);
  async function load() {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw new Error('Sign in before saving a resume.');
    const result = await supabase
      .from('resume_versions')
      .select('id,name')
      .eq('user_id', user.id)
      .is('archived_at', null);
    if (result.error) throw result.error;
    setVersions(result.data);
  }
  return (
    <div>
      {!versions && (
        <button className={button} type="button" onClick={() => void load().catch(() => setError(true))}>
          Choose or tailor resume
        </button>
      )}
      {error && <p role="alert">Could not load versions. You can still save the application.</p>}
      {versions && (
        <label>
          <span>Resume after saving</span>
          <select className={input} onChange={(e) => select(e.target.value)}>
            <option value="">No link</option>
            <option value="tailor">Open ResumeGPT to tailor</option>
            {versions.map((v) => (
              <option value={v.id} key={v.id}>
                Link draft · {v.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
export async function associate(owner: string, application: number, version: string) {
  const { error } = await supabase
    .from('application_resume_versions')
    .insert({ user_id: owner, application_id: application, resume_version_id: version });
  if (error) throw error;
}
