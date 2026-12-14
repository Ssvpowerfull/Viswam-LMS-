import { useCallback, useRef, useState, type MutableRefObject } from 'react';

/** NEW-CAST-01: replay this much on each hand-off (phone to TV and back) so nothing is missed; our choice, like the Cast receiver rule of rewinding 5-10 s on resume. */
export const CAST_HANDOFF_REWIND_S = 5;

/** What the TV is doing, plus the remote controls for it. Null when not casting. */
export type CastTvState = {
  name: string;
  position: number;
  duration: number;
  playing: boolean;
  play: () => void;
  pause: () => void;
  seek: (seconds: number) => void;
};

export type CastTvListener = (tv: CastTvState | null, lastPosition?: number | null) => void;

/**
 * NEW-CAST-01: one player at a time. While a Cast session is on, the phone player pauses and its
 * controls drive the TV; when it ends, the phone resumes where the TV was.
 * Pure React state, so it is safe in builds without the Cast module (the TV side lives in OttCastTvBridge).
 */
export function useOttCastHandoff({
  positionRef,
  pauseLocal,
  resumeLocalAt,
}: {
  positionRef: MutableRefObject<number>;
  pauseLocal: () => void;
  resumeLocalAt: (seconds: number) => void;
}) {
  const [tv, setTv] = useState<CastTvState | null>(null);
  const castingRef = useRef(false);
  const actionsRef = useRef({ pauseLocal, resumeLocalAt });
  actionsRef.current = { pauseLocal, resumeLocalAt };

  const getStartTime = useCallback(() => positionRef.current, [positionRef]);

  const onTvState = useCallback<CastTvListener>((next, lastPosition) => {
    if (next) {
      if (!castingRef.current) {
        castingRef.current = true;
        actionsRef.current.pauseLocal();
      }
      setTv(next);
      return;
    }
    if (!castingRef.current) return;
    castingRef.current = false;
    setTv(null);
    if (lastPosition != null) actionsRef.current.resumeLocalAt(Math.max(0, lastPosition - CAST_HANDOFF_REWIND_S));
  }, []);

  return { tv, castingRef, getStartTime, onTvState };
}
