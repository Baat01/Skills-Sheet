import { createContext, useContext } from 'react';

export interface CanvasInteractionHandlers {
  onSelectSkill?: (sectionId: string, skillId: string) => void;
  onSelectStats?: () => void;
}

const CanvasInteractionContext = createContext<CanvasInteractionHandlers>({});

export const CanvasInteractionProvider = CanvasInteractionContext.Provider;

export function useCanvasInteraction(): CanvasInteractionHandlers {
  return useContext(CanvasInteractionContext);
}
