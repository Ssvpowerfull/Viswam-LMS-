import { useEffect } from 'react';
import { BackHandler, Platform } from 'react-native';

type Options = {
  onBack?: () => boolean;
  enabled?: boolean;
};

/** Android TV / Fire TV back button — use on OTT and TV layouts. */
export function useAndroidTvRemote({ onBack, enabled = true }: Options = {}) {
  useEffect(() => {
    if (!enabled || Platform.OS !== 'android') return;

    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (onBack) return onBack();
      return false;
    });

    return () => sub.remove();
  }, [onBack, enabled]);
}
