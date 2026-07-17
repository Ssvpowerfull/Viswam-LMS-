/// <reference path="./react-native-tv.d.ts" />
import { useEffect, useRef } from 'react';
import { BackHandler, DeviceEventEmitter, Platform } from 'react-native';
import type { HWEvent } from './react-native-tv';

export type TvRemoteEvent = HWEvent;

const ANDROID_TV_REMOTE_EVENT = 'AndroidTvRemoteKey';

export type TvRemoteHandlers = {
  onUp?: () => boolean;
  onDown?: () => boolean;
  onLeft?: () => boolean;
  onRight?: () => boolean;
  onSelect?: () => boolean;
  onBack?: () => boolean;
  onPlay?: () => boolean;
  onPause?: () => boolean;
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
 * Android TV / Google TV remote - D-pad, center, back, and media keys.
 * Native Android dispatch still runs so focus movement remains backward compatible.
 */
export function useAndroidTvRemote({
  enabled = true,
  onUp,
  onDown,
  onLeft,
  onRight,
  onSelect,
  onBack,
  onPlay,
  onPause,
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
    onPlay,
    onPause,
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
      onPlay,
      onPause,
      onPlayPause,
      onRewind,
      onFastForward,
    };
  }, [
    onUp,
    onDown,
    onLeft,
    onRight,
    onSelect,
    onBack,
    onPlay,
    onPause,
    onPlayPause,
    onRewind,
    onFastForward,
  ]);

  useEffect(() => {
    if (!enabled || !Platform.isTV) return;

    const nativeSub =
      Platform.OS === 'android'
        ? DeviceEventEmitter.addListener(ANDROID_TV_REMOTE_EVENT, (event: HWEvent) => {
            dispatchTvEvent(handlersRef.current, event);
          })
        : null;
    const tvHandler = createTvEventHandler();
    tvHandler?.enable(null, (_component, event) => {
      // Standard React Native Android does not ship TVEventHandler. The native
      // MainActivity emitter above is the Android source; this remains for
      // react-native-tvos/iOS compatibility.
      if (Platform.OS !== 'android') dispatchTvEvent(handlersRef.current, event);
    });

    return () => {
      nativeSub?.remove();
      tvHandler?.disable();
    };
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

function dispatchTvEvent(handlers: TvRemoteHandlers, event: HWEvent): void {
  switch (event.eventType) {
    case 'up':
      handlers.onUp?.();
      break;
    case 'down':
      handlers.onDown?.();
      break;
    case 'left':
      handlers.onLeft?.();
      break;
    case 'right':
      handlers.onRight?.();
      break;
    case 'select':
      handlers.onSelect?.();
      break;
    case 'play':
      handlers.onPlay?.();
      break;
    case 'pause':
      handlers.onPause?.();
      break;
    case 'playPause':
      handlers.onPlayPause?.();
      break;
    case 'rewind':
      handlers.onRewind?.();
      break;
    case 'fastForward':
      handlers.onFastForward?.();
      break;
    default:
      break;
  }
}
