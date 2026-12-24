import { InterviewPrep } from '../career/InterviewPrep';
import { useContext, useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { workspaceHref, loadOpportunity, readVersion, type JobSelection, type OpportunityTool } from '../services/resumeOpportunity';
import { OwlfferLoader } from '../components/OwlfferLoader';
import { JobGPT } from './JobGPT';
import { ResumeGPT } from './ResumeGPT';
import { WorkspaceDrafts, type WorkspaceDraft } from '../services/workspaceDrafts';

const tools = { resumegpt: ResumeGPT, jobgpt: JobGPT };

export function OpportunityRoute({ tool }: Readonly<{ tool: OpportunityTool }>) {
  const { user } = useAuth();
  if (!user) return <OwlfferLoader mood="curious" message="Loading account…" />;
  return <AccountWorkspace key={user.id + tool} userId={user.id} tool={tool} />;
}

function AccountWorkspace({ userId, tool }: Readonly<{ userId: string; tool: OpportunityTool }>) {
  const [drafts] = useState(() => new Map<string, WorkspaceDraft>());
  const [params] = useSearchParams();
  const location=useLocation();
  const Workspace = tools[tool];
  const selected = ['applicationId', 'savedJobId', 'versionId'].some(key => params.has(key));
  return (
    <WorkspaceDrafts.Provider value={drafts}>
      {location.state?.linkFailed && <p role="alert">Application saved. Link the selected version manually.</p>}
      {selected ? <JobLoader key={params.toString()} userId={userId} tool={tool} params={params} /> : <Workspace />}
    </WorkspaceDrafts.Provider>
  );
}

function JobLoader({ tool, userId, params }: Readonly<{ tool: OpportunityTool; userId: string; params: URLSearchParams }>) {
  const Workspace = tools[tool];
  const drafts = useContext(WorkspaceDrafts);
  const [selection, setSelection] = useState<JobSelection>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    async function load() {
      const job = await loadOpportunity(userId, params);
      const explicitVersionId = params.get('prepare') === '1' && tool === 'jobgpt' ? undefined : params.get('versionId') ?? undefined;
      const preferred = tool === 'jobgpt' ? job.confirmedId ?? job.draftId : job.draftId ?? job.confirmedId;
      const kept = drafts?.get(workspaceHref(job) + (explicitVersionId ?? ''));
      const id = kept?.versionId === undefined ? explicitVersionId ?? preferred : kept.versionId;
      const version = id === null ? undefined : await readVersion(userId, id);
      if (active) setSelection({ job, version, explicitVersionId });
    }
    void load().catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [userId, params, tool, drafts]);
  if (failed) return <p role="alert">This job or resume version is unavailable. <Link className="underline" to="/dashboard">Back to dashboard</Link></p>;
  if (!selection) return <OwlfferLoader mood="curious" message="Loading job and resume…" />;
  if (tool === 'jobgpt' && params.get('prepare') === '1') return <InterviewPrep owner={userId} selection={selection}/>;
  return <Workspace selection={selection} />;
}
