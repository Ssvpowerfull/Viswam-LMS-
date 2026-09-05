import { useCallback, useEffect, useRef, useState } from 'react';
import * as FileSystem from 'expo-file-system/legacy';
import { detectDocument, type OmrLiveDetectionResult } from './DocumentDetector';
import type { CameraEngine } from './CameraEngine';

/** One request at a time; cancellation also drains any native camera capture. */
export function useLiveDetectionLoop({ enabled, camera }: { enabled: boolean; camera: CameraEngine }) {
  const [tick, setTick] = useState<OmrLiveDetectionResult | null>(null);
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const stopRef = useRef<() => Promise<void>>(async () => {});
  const stop = useCallback(() => stopRef.current(), []);

  useEffect(() => {
    setTick(null);
    if (!enabled) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;
    let inFlight: Promise<void> = Promise.resolve();
    const previousStop = stopRef.current;
    const halt = async () => {
      stopped = true;
      clearTimeout(timer);
      controller?.abort();
      await inFlight;
    };
    stopRef.current = halt;
    const poll = async () => {
      let uri: string | undefined;
      let deadline: ReturnType<typeof setTimeout> | undefined;
      try {
        await previousStop();
        if (stopped) return;
        const photo = await cameraRef.current.captureStill({ fast: true });
        uri = photo?.uri;
        if (stopped) return;
        if (!uri) throw new Error('Camera is not ready. Please wait.');
        controller = new AbortController();
        deadline = setTimeout(() => controller?.abort(), 10000);
        const result = await detectDocument(uri, controller.signal);
        if (!stopped) setTick(controller.signal.aborted
          ? { ok: false, status: 'error', message: 'Detection timed out. Check your connection; retrying…' }
          : result);
      } catch {
        if (!stopped) setTick({ ok: false, status: 'error', message: 'Could not check the sheet. Check your connection; retrying…' });
      } finally {
        clearTimeout(deadline);
        if (uri) await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
        if (!stopped) timer = setTimeout(() => { inFlight = poll(); }, 400);
      }
    };
    timer = setTimeout(() => { inFlight = poll(); }, 400);
    return () => { void halt(); };
  }, [enabled]);

  return { tick, stop };
}
