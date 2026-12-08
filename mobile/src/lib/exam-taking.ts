import { useSyncExternalStore } from 'react';

let taking = false;
const listeners = new Set<() => void>();

export function setExamTaking(value: boolean) {
  if (taking === value) return;
  taking = value;
  listeners.forEach((listener) => listener());
}

export function useExamTaking() {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => taking,
    () => false,
  );
}
