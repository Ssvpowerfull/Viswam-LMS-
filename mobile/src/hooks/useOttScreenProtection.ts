import { useEffect } from 'react';
import * as ScreenCapture from 'expo-screen-capture';

/** Block screenshots and screen recording while OTT is active (Android FLAG_SECURE; iOS capture prevention). */
export function useOttScreenProtection(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    void ScreenCapture.preventScreenCaptureAsync().catch(() => {});
    return () => {
      void ScreenCapture.allowScreenCaptureAsync().catch(() => {});
    };
  }, [enabled]);
}
