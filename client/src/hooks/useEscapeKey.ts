import { useEffect } from 'react';

/**
 * Calls `onEscape` when Escape is pressed, unless something inside already handled the key
 * (an open picker or menu calls preventDefault). For dialogs where closing loses little.
 */
export const useEscapeKey = (onEscape: () => void, enabled = true) => {
  useEffect(() => {
    if (!enabled) return undefined;
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) onEscape();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onEscape, enabled]);
};
