import { useEffect, useRef } from 'react';
import { useUIStore } from '../stores/useUIStore';
import { useTutorialStore } from '../stores/useTutorialStore';
import {
  FIRST_PRODUCTION_CHAIN_PROMPT_KEY,
  FIRST_PRODUCTION_CHAIN_TUTORIAL_ID,
} from '../tutorials/firstProductionChain';

export function useFirstTutorialPrompt(isAutosaveLoaded: boolean): void {
  const promptShownRef = useRef(false);

  useEffect(() => {
    if (!isAutosaveLoaded || promptShownRef.current) return;
    promptShownRef.current = true;

    if (localStorage.getItem(FIRST_PRODUCTION_CHAIN_PROMPT_KEY)) return;

    void useUIStore
      .getState()
      .confirm({
        title: 'First Production Chain Tutorial',
        message:
          'Would you like to walk through building your first production chain, using Gearbox as the example?',
        confirmLabel: 'START TUTORIAL',
        cancelLabel: 'SKIP',
        intent: 'info',
      })
      .then((confirmed) => {
        localStorage.setItem(FIRST_PRODUCTION_CHAIN_PROMPT_KEY, 'seen');
        if (confirmed) {
          void useTutorialStore
            .getState()
            .startTutorial(FIRST_PRODUCTION_CHAIN_TUTORIAL_ID, 'first-visit');
        }
      });
  }, [isAutosaveLoaded]);
}
