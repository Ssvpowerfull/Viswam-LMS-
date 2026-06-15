import { useEffect } from 'react';
import * as ScreenCapture from 'expo-screen-capture';
import { isExpoGo } from '@/src/lib/viswam-video-playback';

/** Block screenshots while OTT plays — skipped in Expo Go (can crash with video on iOS). */
export function useOttScreenProtection(enabled: boolean) {
  useEffect(() => {
    if (!enabled || isExpoGo()) return;
    void ScreenCapture.preventScreenCaptureAsync().catch(() => {});
    return () => {
      void ScreenCapture.allowScreenCaptureAsync().catch(() => {});
    };
  }, [enabled]);
}
