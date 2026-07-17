import { useEffect, useRef } from 'react';

type TabResetListener = (tabName: string) => void;

const listeners = new Set<TabResetListener>();

/** Broadcast that a bottom-nav tab was pressed and should return to its first page. */
export function emitTabReset(tabName: string) {
  listeners.forEach((listener) => {
    try {
      listener(tabName);
    } catch {
      // ignore listener failures
    }
  });
}

/**
 * Run `onReset` whenever one of the given bottom-nav tabs is pressed, so screens
 * with internal drill-down state can jump back to their first page.
 */
export function useTabPressReset(tabNames: string | string[], onReset: () => void) {
  const onResetRef = useRef(onReset);
  onResetRef.current = onReset;

  const namesKey = Array.isArray(tabNames) ? tabNames.join('|') : tabNames;

  useEffect(() => {
    const names = namesKey.split('|');
    const listener: TabResetListener = (tabName) => {
      if (names.includes(tabName)) onResetRef.current();
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [namesKey]);
}
