import { createContext, useContext, useLayoutEffect } from 'react';

export interface WorkspaceDraft {
  resume?: string;
  yaml?: string;
  versionId?: string | null;
  description?: string;
}

export const WorkspaceDrafts = createContext<Map<string, WorkspaceDraft> | null>(null);

// Browser history can switch jobs without going through the picker.
interface WorkspaceChanges {
  resumeText: string;
  resumeDirty: boolean;
  yaml?: string;
  jobDescription: string;
  savedDescription: string;
  selectedVersionId: string | null;
  bookmarkChanged: boolean;
}

export function useRememberDraft(key: string, changes: WorkspaceChanges) {
  const yaml = changes.resumeDirty ? changes.yaml : undefined;
  const resume = changes.resumeDirty ? changes.resumeText : undefined;
  const versionId = changes.bookmarkChanged ? changes.selectedVersionId : undefined;
  const description = changes.jobDescription === changes.savedDescription ? undefined : changes.jobDescription;
  const drafts = useContext(WorkspaceDrafts);
  useLayoutEffect(() => {
    if (!drafts) return;
    if (resume === undefined && description === undefined && versionId === undefined) {
      drafts.delete(key);
    } else {
      drafts.set(key, { resume, description, versionId, yaml });
    }
  }, [drafts, key, resume, description, versionId, yaml]);
}
