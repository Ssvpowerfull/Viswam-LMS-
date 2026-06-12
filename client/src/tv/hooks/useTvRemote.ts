import { useEffect } from 'react';
import { tvBack } from '../platform';

type TvRemoteHandlers = {
  onBack?: () => void;
  enabled?: boolean;
};

const BACK_KEYS = new Set(['Backspace', 'Escape', 'BrowserBack', 'GoBack', 'XF86Back']);

/** Map TV remote keys — Back, media keys, Enter handled by focus system. */
export function useTvRemote({ onBack, enabled = true }: TvRemoteHandlers = {}) {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key;
      if (BACK_KEYS.has(key) || event.keyCode === 10009) {
        event.preventDefault();
        if (onBack) onBack();
        else tvBack();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onBack, enabled]);
}
