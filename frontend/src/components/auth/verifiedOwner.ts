import { createContext } from 'react';

export const VerifiedOwner = createContext<{ id: string; email?: string; method?: string } | undefined>(undefined);
