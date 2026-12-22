import { useEffect, useRef } from 'react';
import { tvBack } from '../platform';

type TvRemoteHandlers = {
  onBack?: () => void;
  enabled?: boolean;
};

const BACK_KEYS = new Set(['Backspace', 'Escape', 'BrowserBack', 'GoBack', 'XF86Back']);

/**
 * AUD-05: Back belongs to the topmost layer only. Every mounted handler joins a stack (shell first, then any
 * player opened over it) and one window listener runs just the newest — so closing a player never also leaves
 * the page.
 */
const backStack: Array<{ current: (() => void) | undefined }> = [];

function onKeyDown(event: KeyboardEvent) {
  if (!BACK_KEYS.has(event.key) && event.keyCode !== 10009) return;
  // Backspace edits text in a field; it is not Back there.
  const active = document.activeElement;
  if (event.key === 'Backspace' && (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement)) return;
  const top = backStack[backStack.length - 1];
  if (!top) return;
  event.preventDefault();
  if (event.repeat) return;
  if (top.current) top.current();
  else tvBack();
}

/** Map TV remote keys — Back, media keys, Enter handled by focus system. */
export function useTvRemote({ onBack, enabled = true }: TvRemoteHandlers = {}) {
  const handler = useRef(onBack);
  handler.current = onBack;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    const entry = handler;
    backStack.push(entry);
    if (backStack.length === 1) window.addEventListener('keydown', onKeyDown, true);
    return () => {
      backStack.splice(backStack.lastIndexOf(entry), 1);
      if (backStack.length === 0) window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [enabled]);
}
