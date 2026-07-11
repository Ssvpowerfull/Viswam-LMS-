/** Radix Dialog can leave body scroll-lock / pointer-events after native confirm() in Electron. */
export function releaseRadixDialogLock(): void {
  if (typeof document === "undefined") return;
  const body = document.body;
  body.style.pointerEvents = "";
  body.style.overflow = "";
  body.removeAttribute("data-scroll-locked");
}

export function nativeConfirm(message: string): boolean {
  releaseRadixDialogLock();
  try {
    return window.confirm(message);
  } finally {
    releaseRadixDialogLock();
    window.setTimeout(() => releaseRadixDialogLock(), 0);
  }
}
