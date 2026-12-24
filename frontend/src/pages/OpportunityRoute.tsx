import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { loadOpportunity, readVersion, type JobSelection, type OpportunityTool } from '../services/resumeOpportunity';
import { OwlfferLoader } from '../components/OwlfferLoader';
import { JobGPT } from './JobGPT';
import { ResumeGPT } from './ResumeGPT';

const tools = { resumegpt: ResumeGPT, jobgpt: JobGPT };

export function OpportunityRoute({ tool }: Readonly<{ tool: OpportunityTool }>) {
  const [params] = useSearchParams();
  const Workspace = tools[tool];
  if (!params.has('applicationId') && !params.has('savedJobId') && !params.has('versionId')) {
    return <Workspace />;
  }
  return <SelectedTool key={tool + params.toString()} tool={tool} params={params} />;
}

function SelectedTool({ tool, params }: Readonly<{ tool: OpportunityTool; params: URLSearchParams }>) {
  const { user } = useAuth();
  if (!user) return <OwlfferLoader mood="curious" message="Loading account…" />;
  return <JobLoader key={user.id} userId={user.id} tool={tool} params={params} />;
}

function JobLoader({ tool, userId, params }: Readonly<{ tool: OpportunityTool; userId: string; params: URLSearchParams }>) {
  const Workspace = tools[tool];
  const [selection, setSelection] = useState<JobSelection>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    async function load() {
      const job = await loadOpportunity(userId, params);
      const id = params.get('versionId') ?? job.draftId ?? job.confirmedId;
      const version = id === null ? undefined : await readVersion(userId, id);
      if (active) setSelection({ job, version });
    }
    void load().catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [userId, params]);
  if (failed) return <p role="alert">This job or resume version is unavailable. <Link className="underline" to="/dashboard">Back to dashboard</Link></p>;
  if (!selection) return <OwlfferLoader mood="curious" message="Loading job and resume…" />;
  return <Workspace selection={selection} />;
}
