/// <reference path="./react-native-tv.d.ts" />
import { useCallback, useEffect, useRef } from 'react';
import { BackHandler, Platform } from 'react-native';
import type { HWEvent } from './react-native-tv';

export type TvRemoteEvent = HWEvent;

export type TvRemoteHandlers = {
  onUp?: () => boolean;
  onDown?: () => boolean;
  onLeft?: () => boolean;
  onRight?: () => boolean;
  onSelect?: () => boolean;
  onBack?: () => boolean;
  onPlayPause?: () => boolean;
  onRewind?: () => boolean;
  onFastForward?: () => boolean;
};

type Options = TvRemoteHandlers & {
  enabled?: boolean;
};

type TVEventHandlerInstance = {
  enable: (component: null, callback: (component: unknown, event: HWEvent) => void) => void;
  disable: () => void;
};

function createTvEventHandler(): TVEventHandlerInstance | null {
  try {
    const mod = require('react-native/Libraries/Components/TV/TVEventHandler');
    const TVEventHandler = mod.default ?? mod;
    return new TVEventHandler();
  } catch {
    return null;
  }
}

/**
 * Android TV / Google TV remote — D-pad, center, back, and media keys.
 * Returns true from handlers to consume the event (block default focus navigation).
 */
export function useAndroidTvRemote({
  enabled = true,
  onUp,
  onDown,
  onLeft,
  onRight,
  onSelect,
  onBack,
  onPlayPause,
  onRewind,
  onFastForward,
}: Options = {}) {
  const handlersRef = useRef({
    onUp,
    onDown,
    onLeft,
    onRight,
    onSelect,
    onBack,
    onPlayPause,
    onRewind,
    onFastForward,
  });

  useEffect(() => {
    handlersRef.current = {
      onUp,
      onDown,
      onLeft,
      onRight,
      onSelect,
      onBack,
      onPlayPause,
      onRewind,
      onFastForward,
    };
  }, [onUp, onDown, onLeft, onRight, onSelect, onBack, onPlayPause, onRewind, onFastForward]);

  useEffect(() => {
    if (!enabled || !Platform.isTV) return;

    const tvHandler = createTvEventHandler();
    if (!tvHandler) return;

    tvHandler.enable(null, (_component, event) => {
      const h = handlersRef.current;
      switch (event.eventType) {
        case 'up':
          h.onUp?.();
          break;
        case 'down':
          h.onDown?.();
          break;
        case 'left':
          h.onLeft?.();
          break;
        case 'right':
          h.onRight?.();
          break;
        case 'select':
          h.onSelect?.();
          break;
        case 'playPause':
          h.onPlayPause?.();
          break;
        case 'rewind':
          h.onRewind?.();
          break;
        case 'fastForward':
          h.onFastForward?.();
          break;
        default:
          break;
      }
    });

    return () => tvHandler.disable();
  }, [enabled]);

  useEffect(() => {
    if (!enabled || Platform.OS !== 'android') return;

    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (handlersRef.current.onBack) return handlersRef.current.onBack();
      return false;
    });

    return () => sub.remove();
  }, [enabled]);
}
