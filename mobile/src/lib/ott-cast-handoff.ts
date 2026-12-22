import { useCallback, useRef, useState, type MutableRefObject } from 'react';

/** NEW-CAST-01: replay this much on each hand-off (phone to TV and back) so nothing is missed; our choice, like the Cast receiver rule of rewinding 5-10 s on resume. */
export const CAST_HANDOFF_REWIND_S = 5;

/** What the TV is doing, plus the remote controls for it. Null when not casting. */
export type CastTvState = {
  name: string;
  position: number;
  duration: number;
  playing: boolean;
  volume?: number;
  setVolume?: (level: number) => void;
  play: () => void;
  pause: () => void;
  seek: (seconds: number) => void;
};

export type CastTvListener = (tv: CastTvState | null, lastPosition?: number | null, phase?: 'connecting' | 'cancelled') => void;

/**
 * NEW-CAST-01: one player at a time. While a Cast session is on, the phone player pauses and its
 * controls drive the TV; when it ends, the phone resumes where the TV was.
 * Pure React state, so it is safe in builds without the Cast module (the TV side lives in OttCastTvBridge).
 */
export function useOttCastHandoff({
  positionRef,
  shouldPlay = true,
  pauseLocal,
  resumeLocalAt,
}: {
  positionRef: MutableRefObject<number>;
  pauseLocal: () => void;
  shouldPlay?: boolean;
  resumeLocalAt: (seconds: number, play: boolean) => void;
}) {
  const [tv, setTv] = useState<CastTvState | null>(null);
  const castingRef = useRef(false);
  const pending = useRef(false);
  const origin = useRef({ position: 0, play: true });
  const actionsRef = useRef({ pauseLocal, resumeLocalAt, shouldPlay });
  actionsRef.current = { pauseLocal, resumeLocalAt, shouldPlay };

  const getStartTime = useCallback(() => positionRef.current, [positionRef]);

  const onTvState = useCallback<CastTvListener>((next, lastPosition, phase) => {
    if (next || phase === 'connecting') {
      if (!castingRef.current) {
        origin.current = { position: positionRef.current, play: actionsRef.current.shouldPlay };
        castingRef.current = true;
        pending.current = !next;
        actionsRef.current.pauseLocal();
      }
      if (next) {
        pending.current = false;
        setTv(next);
      }
      return;
    }
    if (!castingRef.current || (phase === 'cancelled' && !pending.current)) return;
    const restore = pending.current || lastPosition == null
      ? origin.current.position : Math.max(0, lastPosition - CAST_HANDOFF_REWIND_S);
    pending.current = false;
    castingRef.current = false;
    setTv(null);
    actionsRef.current.resumeLocalAt(restore, origin.current.play);
  }, []);

  return { tv, castingRef, getStartTime, onTvState };
}
