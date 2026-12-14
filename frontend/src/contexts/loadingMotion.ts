import { createContext } from 'react';

export const LoadingMotion = createContext<{
  canPlay: () => boolean;
  begin: () => void;
  end: () => void;
} | null>(null);
