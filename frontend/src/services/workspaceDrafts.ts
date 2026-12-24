import { createContext } from 'react';

export interface WorkspaceDraft {
  resume?: string;
  versionId?: string | null;
  description?: string;
}

export const WorkspaceDrafts = createContext<Map<string, WorkspaceDraft> | null>(null);
