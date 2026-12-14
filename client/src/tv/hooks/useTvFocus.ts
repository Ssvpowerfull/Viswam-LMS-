import { useCallback, useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE = '[data-tv-focusable="true"]';
/** Full-screen layers (players) mark their root with this; while one is open, focus stays inside it. */
export const TV_OVERLAY = '[data-tv-overlay="true"]';

export type TvDirection = 'up' | 'down' | 'left' | 'right';
export type TvRect = { left: number; top: number; right: number; bottom: number };

/** Items whose top edges differ by less than this count as one row (sub-pixel and border differences). */
const ROW_TOLERANCE_PX = 16;

const KEY_DIRECTIONS: Record<string, TvDirection> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

/**
 * AUD-01..03: pick the next target from rendered geometry, not a fixed column count — works for any responsive
 * grid, stacked card actions, the header and the bottom nav. Up/Down go to the nearest row ahead, then to the
 * item in that row closest sideways; Left/Right stay on the current row. Returns -1 when nothing lies that way.
 */
export function pickTvTarget(from: TvRect, candidates: TvRect[], direction: TvDirection): number {
  const horizontal = direction === 'left' || direction === 'right';
  const mid = (r: TvRect) => (horizontal ? (r.top + r.bottom) / 2 : (r.left + r.right) / 2);
  const scored = candidates
    .map((c, i) => ({
      i,
      ahead: horizontal
        ? direction === 'right' ? c.left - from.right : from.left - c.right
        : direction === 'down' ? c.top - from.bottom : from.top - c.bottom,
      sideGap: horizontal
        ? Math.max(0, c.top - from.bottom, from.top - c.bottom)
        : Math.max(0, c.left - from.right, from.left - c.right),
      offset: Math.abs(mid(c) - mid(from)),
    }))
    .filter((c) => c.ahead >= -1 && (!horizontal || c.sideGap === 0));
  if (!scored.length) return -1;
  const rowAhead = Math.min(...scored.map((c) => c.ahead));
  const pool = horizontal ? scored : scored.filter((c) => c.ahead <= rowAhead + ROW_TOLERANCE_PX);
  pool.sort((a, b) => (horizontal ? a.ahead - b.ahead : a.sideGap - b.sideGap) || a.offset - b.offset);
  return pool[0].i;
}

function focusablesIn(scope: ParentNode): HTMLElement[] {
  return Array.from(scope.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => !el.hasAttribute('disabled') && el.getClientRects().length > 0,
  );
}

/** The topmost open overlay, else the whole page (header, content and bottom nav). */
function focusScope(): ParentNode {
  const overlays = document.querySelectorAll(TV_OVERLAY);
  return overlays.length ? overlays[overlays.length - 1] : document;
}

function focusTarget(el: HTMLElement) {
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
}

function isTextField(el: Element | null): boolean {
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
}

type Options = {
  enabled?: boolean;
};

/** Spatial D-pad navigation for TV remotes (↑ ↓ ← → + Enter). */
export function useTvFocus({ enabled = true }: Options = {}) {
  const containerRef = useRef<HTMLDivElement>(null);

  const moveFocus = useCallback((direction: TvDirection) => {
    const scope = focusScope();
    const items = focusablesIn(scope);
    if (!items.length) return;

    const active = document.activeElement as HTMLElement | null;
    if (!active || !items.includes(active)) {
      // Nothing (or something outside an open overlay) has focus: start inside the current scope.
      const page = scope === document ? containerRef.current : null;
      focusTarget((page && focusablesIn(page)[0]) || items[0]);
      return;
    }

    const others = items.filter((el) => el !== active);
    const next = pickTvTarget(active.getBoundingClientRect(), others.map((el) => el.getBoundingClientRect()), direction);
    if (next >= 0) focusTarget(others[next]);
  }, []);

  useEffect(() => {
    if (!enabled) return;

    const onKeyDown = (event: KeyboardEvent) => {
      const direction = KEY_DIRECTIONS[event.key];
      if (direction) {
        // Left/right inside a text field move the caret.
        if ((direction === 'left' || direction === 'right') && isTextField(document.activeElement)) return;
        event.preventDefault();
        moveFocus(direction);
      } else if (event.key === 'Enter') {
        const active = document.activeElement as HTMLElement | null;
        // AUD-04: Enter only activates targets in the topmost layer, never a card under an open player.
        if (active?.dataset.tvFocusable === 'true') {
          event.preventDefault();
          if (focusablesIn(focusScope()).includes(active)) active.click();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [enabled, moveFocus]);

  const focusFirst = useCallback(() => {
    const items = containerRef.current ? focusablesIn(containerRef.current) : [];
    if (items[0]) focusTarget(items[0]);
  }, []);

  return { containerRef, focusFirst };
}

/** AUD-04: an overlay takes focus when it opens and gives it back to the card that opened it when it closes. */
export function useTvOverlayFocus(overlayRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const first = overlayRef.current ? focusablesIn(overlayRef.current)[0] : undefined;
    first?.focus({ preventScroll: true });
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [overlayRef]);
}
