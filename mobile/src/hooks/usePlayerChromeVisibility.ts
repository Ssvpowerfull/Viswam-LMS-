import { useCallback, useEffect, useRef, useState } from 'react';

/** Auto-hide delay while playing (owned controls — not synced to native ExoPlayer). */
const CHROME_HIDE_MS = 3000;

type Options = {
  playing: boolean;
  resetKey?: string | number;
  keepVisible?: boolean;
};

/**
 * Single visibility clock for title + scrubber (no native-control mirroring).
 */
export function usePlayerChromeVisibility({ playing, resetKey, keepVisible = false }: Options) {
  const [visible, setVisible] = useState(true);
  const visibleRef = useRef(true);
  const playingRef = useRef(playing);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  visibleRef.current = visible;
  playingRef.current = playing;

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const scheduleHide = useCallback(() => {
    clearHideTimer();
    if (!playingRef.current || keepVisible) return;
    hideTimerRef.current = setTimeout(() => {
      hideTimerRef.current = null;
      visibleRef.current = false;
      setVisible(false);
    }, CHROME_HIDE_MS);
  }, [clearHideTimer, keepVisible]);

  const show = useCallback(() => {
    visibleRef.current = true;
    setVisible(true);
    scheduleHide();
  }, [scheduleHide]);

  const hide = useCallback(() => {
    clearHideTimer();
    if (keepVisible) return;
    visibleRef.current = false;
    setVisible(false);
  }, [clearHideTimer, keepVisible]);

  const toggle = useCallback(() => {
    if (visibleRef.current) hide();
    else show();
  }, [hide, show]);

  useEffect(() => {
    visibleRef.current = true;
    setVisible(true);
    scheduleHide();
    return clearHideTimer;
  }, [resetKey, scheduleHide, clearHideTimer]);

  useEffect(() => {
    if (!playing) {
      clearHideTimer();
      visibleRef.current = true;
      setVisible(true);
      return;
    }
    if (visibleRef.current) scheduleHide();
  }, [playing, scheduleHide, clearHideTimer]);

  useEffect(() => () => clearHideTimer(), [clearHideTimer]);

  return {
    chromeVisible: keepVisible || visible,
    showChrome: show,
    hideChrome: hide,
    toggleChrome: toggle,
  };
}
