import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { DeviceEventEmitter, Platform, useWindowDimensions, type View } from 'react-native';

const TV_FOCUS = '#34d399';
/** Air-mouse pointer on a phone/box auto-hides. On a real TV the pointer is
 * the user's only cue of "where am I", so it never auto-hides there. */
const HIDE_AFTER_MS = 5000;
/** Emitted by MainActivity.dispatchKeyEvent (see tv/withAndroidTv.js). */
const ANDROID_TV_REMOTE_EVENT = 'AndroidTvRemoteKey';
const SELECT_FLASH_MS = 160;
/** Fallback nudge (fraction of the window) applied on a raw D-pad press.
 * Plain Pressables never grab native Android focus, so Activity.currentFocus
 * stays null and AndroidTvFocus never reports valid bounds for them - without
 * this the pointer sits frozen at its initial position forever. A real
 * AndroidTvFocus/TvFocusablePressable snap (fires right after, on the native
 * focus-change listener) overrides this with the exact focused bounds. */
const DPAD_STEP_FRACTION = 0.12;

type RemoteKeyEvent = { eventType?: string; keyCode?: number; repeatCount?: number };

export type FocusBounds = { x: number; y: number; width: number; height: number };

type Point = { x: number; y: number };

type TvPointerContextValue = {
  position: Point;
  focusBounds: FocusBounds | null;
  focusAt: (bounds: FocusBounds) => void;
  visible: boolean;
  pressed: boolean;
  moveTo: (x: number, y: number) => void;
  syncFocusRef: (ref: RefObject<View | null>) => void;
  onPointerActivity: (x: number, y: number) => void;
  setPressed: (pressed: boolean) => void;
};

const TvPointerContext = createContext<TvPointerContextValue | null>(null);

export function useTvPointer(): TvPointerContextValue | null {
  return useContext(TvPointerContext);
}

/** TV-only - snap the on-screen pointer to a focusable element. */
export function useTvPointerOnFocus() {
  const tvPointer = useTvPointer();
  const ref = useRef<View>(null);

  const onFocus = useCallback(() => {
    tvPointer?.syncFocusRef(ref);
  }, [tvPointer]);

  return { ref, onFocus, enabled: Boolean(tvPointer) };
}

type ProviderProps = {
  children: ReactNode;
  /** Optional override - normally read from window inside the TV-only tree. */
  width?: number;
  height?: number;
};

/**
 * TV and Android boxes: mount pointer state.
 * Always mount on Android (boxes report Platform.isTV === false but may have air mouse).
 * On iOS phones the provider is a lightweight no-op until pointer activity is detected.
 */
export function TvPointerProvider({ children, width, height }: ProviderProps) {
  if (Platform.isTV || Platform.OS === 'android') {
    return (
      <TvPointerProviderImpl width={width} height={height}>
        {children}
      </TvPointerProviderImpl>
    );
  }
  return <>{children}</>;
}

function TvPointerProviderImpl({
  children,
  width: widthProp,
  height: heightProp,
}: ProviderProps) {
  const window = useWindowDimensions();
  const width = widthProp ?? window.width;
  const height = heightProp ?? window.height;
  const [position, setPosition] = useState<Point>(() => ({
    x: Math.max(0, width / 2),
    y: Math.max(0, height / 2),
  }));
  // On non-TV Android devices, start hidden until a pointer event proves an air mouse exists.
  const [visible, setVisible] = useState(Platform.isTV);
  const [focusBounds, setFocusBounds] = useState<FocusBounds | null>(null);
  const [pressed, setPressed] = useState(false);
  // "This device is driven like a TV" — Platform.isTV, or a D-pad remote key
  // was received (some Android TV boxes / projectors report uiMode != tv).
  const tvModeRef = useRef(Platform.isTV);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const positionRef = useRef(position);
  positionRef.current = position;

  const clearHideTimer = useCallback(() => {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  }, []);

  const scheduleHide = useCallback(() => {
    clearHideTimer();
    // A TV has no touch fallback: once the pointer disappears the user has
    // no idea what the remote is pointing at. Keep it on screen there.
    if (tvModeRef.current) return;
    hideTimer.current = setTimeout(() => {
      setVisible(false);
      hideTimer.current = null;
    }, HIDE_AFTER_MS);
  }, [clearHideTimer]);

  const moveTo = useCallback(
    (x: number, y: number) => {
      const clamped = {
        x: Math.min(Math.max(0, x), Math.max(0, width)),
        y: Math.min(Math.max(0, y), Math.max(0, height)),
      };
      setPosition(clamped);
      setVisible(true);
      scheduleHide();
    },
    [height, scheduleHide, width],
  );

  const onPointerActivity = useCallback(
    (x: number, y: number) => {
      setFocusBounds(null);
      moveTo(x, y);
    },
    [moveTo],
  );

  const focusAt = useCallback((bounds: FocusBounds) => {
    if (![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite) || bounds.width <= 0 || bounds.height <= 0) return;
    tvModeRef.current = true;
    clearHideTimer();
    setFocusBounds(bounds);
    moveTo(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  }, [clearHideTimer, moveTo]);

  const syncFocusRef = useCallback(
    (ref: RefObject<View | null>) => {
      ref.current?.measureInWindow((x, y, w, h) => {
        if (w <= 0 || h <= 0) return;
        if (tvModeRef.current) focusAt({ x, y, width: w, height: h });
      });
    },
    [focusAt],
  );

  useEffect(() => {
    setPosition((prev) => ({
      x: Math.min(prev.x, Math.max(0, width)),
      y: Math.min(prev.y, Math.max(0, height)),
    }));
  }, [width, height]);

  useEffect(() => () => clearHideTimer(), [clearHideTimer]);

  // D-pad changes native focus, and a valid AndroidTvFocus/TvFocusablePressable
  // snap is authoritative when it arrives. But plain Pressables never grab
  // native Android focus, so on screens built from them no snap ever comes and
  // the pointer would otherwise sit frozen at its initial position forever
  // ("cursor not showing on Android TV"). Nudge on every raw D-pad press as a
  // fallback; a real snap fires right after (native focus change is posted to
  // the next UI tick) and overrides the nudge with the exact focused bounds.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let flashTimer: ReturnType<typeof setTimeout> | null = null;
    const focusSub = DeviceEventEmitter.addListener('AndroidTvFocus', (event: FocusBounds & { valid: boolean }) => {
      if (event.valid) {
        focusAt(event);
        return;
      }
      // Playback lives in a React Native Modal/Dialog. Activity.currentFocus is
      // often null there, so MainActivity emits valid:false spuriously. Hiding
      // the cursor then freezes D-pad navigation (keys never invent a position).
      if (tvModeRef.current) return;
      setFocusBounds(null);
      setVisible(false);
    });
    const sub = DeviceEventEmitter.addListener(ANDROID_TV_REMOTE_EVENT, (event: RemoteKeyEvent) => {
      const type = event?.eventType;
      if (!['up', 'down', 'left', 'right', 'select'].includes(type || '')) return;
      tvModeRef.current = true;
      clearHideTimer();
      setVisible(true);
      if (type === 'select') {
        setPressed(true);
        if (flashTimer) clearTimeout(flashTimer);
        flashTimer = setTimeout(() => setPressed(false), SELECT_FLASH_MS);
        return;
      }
      setFocusBounds(null);
      const { x, y } = positionRef.current;
      const dx = width * DPAD_STEP_FRACTION;
      const dy = height * DPAD_STEP_FRACTION;
      if (type === 'up') moveTo(x, y - dy);
      else if (type === 'down') moveTo(x, y + dy);
      else if (type === 'left') moveTo(x - dx, y);
      else moveTo(x + dx, y);
    });
    return () => {
      sub.remove(); focusSub.remove();
      if (flashTimer) clearTimeout(flashTimer);
    };
  }, [clearHideTimer, focusAt, height, moveTo, width]);

  const value = useMemo(
    () => ({
      position,
      focusBounds,
      focusAt,
      visible,
      pressed,
      moveTo,
      syncFocusRef,
      onPointerActivity,
      setPressed,
    }),
    [focusAt, focusBounds, moveTo, onPointerActivity, position, pressed, syncFocusRef, visible],
  );

  return <TvPointerContext.Provider value={value}>{children}</TvPointerContext.Provider>;
}

export const tvPointerColor = TV_FOCUS;
