export type OpportunityTool = 'resumegpt' | 'jobgpt';
type Target = { applicationId: number } | { savedJobId: string };

// Only identifiers cross the navigation boundary. Each tool reloads the owner's data.
export function opportunityHref(tool: OpportunityTool, target: Target, versionId?: string) {
  const params = new URLSearchParams();
  if ('applicationId' in target) params.set('applicationId', String(target.applicationId));
  else params.set('savedJobId', target.savedJobId);
  if (versionId) params.set('versionId', versionId);
  return '/' + tool + '?' + params.toString();
}
