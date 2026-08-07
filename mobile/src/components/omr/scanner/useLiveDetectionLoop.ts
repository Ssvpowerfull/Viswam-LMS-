import { useEffect, useRef, useState } from 'react';
import { detectDocument, type OmrLiveDetectionResult } from './DocumentDetector';
import type { CameraEngine } from './CameraEngine';

/** Gap between one detection response and the next request firing — a
 * self-throttling chain, not a fixed wall-clock tick, so a slow backend
 * can't pile up requests. */
const TICK_INTERVAL_MS = 400;

type Params = {
  enabled: boolean;
  camera: CameraEngine;
};

/** Schedules the live camera loop: cheap still -> DocumentDetector ->
 * latest tick state -> schedule next. Owns only the polling mechanics;
 * AutoCaptureEngine decides what to do with each tick. */
export function useLiveDetectionLoop({ enabled, camera }: Params) {
  const [tick, setTick] = useState<OmrLiveDetectionResult | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const generationRef = useRef(0);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const cameraRef = useRef(camera);
  cameraRef.current = camera;

  const stop = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    abortRef.current?.abort();
    abortRef.current = null;
    generationRef.current += 1;
  };

  const schedule = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      void runTick();
    }, TICK_INTERVAL_MS);
  };

  const runTick = async () => {
    if (!enabledRef.current) return;
    const myGeneration = generationRef.current;
    try {
      const photo = await cameraRef.current.captureStill({ fast: true });
      if (!enabledRef.current || myGeneration !== generationRef.current) return;
      if (!photo?.uri) {
        schedule();
        return;
      }
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const result = await detectDocument(photo.uri, controller.signal);
      if (controller.signal.aborted || !enabledRef.current || myGeneration !== generationRef.current) {
        return;
      }
      setTick(result);
      schedule();
    } catch {
      if (enabledRef.current) schedule();
    }
  };

  useEffect(() => {
    if (enabled) {
      schedule();
    } else {
      stop();
      setTick(null);
    }
    return () => stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  return { tick, stop };
}
