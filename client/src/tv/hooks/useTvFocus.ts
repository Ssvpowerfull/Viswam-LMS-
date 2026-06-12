import { useCallback, useEffect, useRef } from 'react';

const FOCUSABLE = '[data-tv-focusable="true"]';
const NAV_ROOT = '[data-tv-nav="true"]';

function focusablesIn(container: HTMLElement | Document | Element | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => !el.hasAttribute('disabled') && el.offsetParent !== null,
  );
}

function navFocusables(): HTMLElement[] {
  const nav = document.querySelector(NAV_ROOT);
  return nav ? focusablesIn(nav) : [];
}

function scrollIntoViewIfNeeded(el: HTMLElement) {
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
}

type Options = {
  enabled?: boolean;
  columns?: number;
};

/** Spatial D-pad navigation for TV remotes (↑ ↓ ← → + Enter). */
export function useTvFocus({ enabled = true, columns = 4 }: Options = {}) {
  const containerRef = useRef<HTMLDivElement>(null);

  const moveFocus = useCallback(
    (direction: 'up' | 'down' | 'left' | 'right') => {
      const root = containerRef.current ?? document;
      const items = focusablesIn(root);
      if (!items.length) return;

      const active = document.activeElement as HTMLElement | null;
      const navItems = navFocusables();
      const inNav = Boolean(active?.closest(NAV_ROOT));

      if (direction === 'up' && inNav && items.length) {
        scrollIntoViewIfNeeded(items[items.length - 1]);
        return;
      }

      if (direction === 'down' && inNav) return;

      if (direction === 'left' || direction === 'right') {
        if (inNav && navItems.length) {
          const navIndex = navItems.indexOf(active as HTMLElement);
          if (navIndex >= 0) {
            const navNext =
              direction === 'left'
                ? navIndex > 0
                  ? navIndex - 1
                  : navIndex
                : navIndex < navItems.length - 1
                  ? navIndex + 1
                  : navIndex;
            if (navItems[navNext]) scrollIntoViewIfNeeded(navItems[navNext]);
          }
          return;
        }
      }

      let index = items.indexOf(active as HTMLElement);
      if (index < 0) {
        if (items[0]) scrollIntoViewIfNeeded(items[0]);
        else if (navItems[0]) scrollIntoViewIfNeeded(navItems[0]);
        return;
      }

      const row = Math.floor(index / columns);
      const col = index % columns;
      const totalRows = Math.ceil(items.length / columns);

      let next = index;
      if (direction === 'left') next = col > 0 ? index - 1 : index;
      if (direction === 'right') next = col < columns - 1 && index + 1 < items.length ? index + 1 : index;
      if (direction === 'up') next = row > 0 ? index - columns : index;
      if (direction === 'down') next = row < totalRows - 1 && index + columns < items.length ? index + columns : index;

      if (direction === 'down' && next === index && navItems[0]) {
        scrollIntoViewIfNeeded(navItems[0]);
        return;
      }

      if (next !== index && items[next]) scrollIntoViewIfNeeded(items[next]);
    },
    [columns],
  );

  useEffect(() => {
    if (!enabled) return;

    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key;
      if (key === 'ArrowUp') {
        event.preventDefault();
        moveFocus('up');
      } else if (key === 'ArrowDown') {
        event.preventDefault();
        moveFocus('down');
      } else if (key === 'ArrowLeft') {
        event.preventDefault();
        moveFocus('left');
      } else if (key === 'ArrowRight') {
        event.preventDefault();
        moveFocus('right');
      } else if (key === 'Enter') {
        const active = document.activeElement as HTMLElement | null;
        if (active?.dataset.tvFocusable === 'true') {
          event.preventDefault();
          active.click();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [enabled, moveFocus]);

  const focusFirst = useCallback(() => {
    const root = containerRef.current ?? document;
    const items = focusablesIn(root);
    if (items[0]) scrollIntoViewIfNeeded(items[0]);
  }, []);

  return { containerRef, focusFirst };
}
