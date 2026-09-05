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
/** After a D-pad press, wait this long for a TvFocusablePressable to snap the
 * pointer onto the newly focused control before falling back to a nudge. */
const FOCUS_SNAP_GRACE_MS = 140;
/** Fallback step (fraction of the window) when the focused control is a plain
 * Pressable that doesn't report its position. */
const DPAD_STEP_FRACTION = 0.12;
const SELECT_FLASH_MS = 160;

type RemoteKeyEvent = { eventType?: string; keyCode?: number; repeatCount?: number };

type Point = { x: number; y: number };

type TvPointerContextValue = {
  position: Point;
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
  const [pressed, setPressed] = useState(false);
  // "This device is driven like a TV" — Platform.isTV, or a D-pad remote key
  // was received (some Android TV boxes / projectors report uiMode != tv).
  const tvModeRef = useRef(Platform.isTV);
  const pointerDetectedRef = useRef(Platform.isTV);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastFocusSnapAtRef = useRef(0);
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
      if (!pointerDetectedRef.current) {
        pointerDetectedRef.current = true;
      }
      moveTo(x, y);
    },
    [moveTo],
  );

  const syncFocusRef = useCallback(
    (ref: RefObject<View | null>) => {
      ref.current?.measureInWindow((x, y, w, h) => {
        if (w <= 0 || h <= 0) return;
        lastFocusSnapAtRef.current = Date.now();
        moveTo(x + w / 2, y + h / 2);
      });
    },
    [moveTo],
  );

  useEffect(() => {
    setPosition((prev) => ({
      x: Math.min(prev.x, Math.max(0, width)),
      y: Math.min(prev.y, Math.max(0, height)),
    }));
  }, [width, height]);

  useEffect(() => () => clearHideTimer(), [clearHideTimer]);

  // Follow the remote. Native Android moves focus between every focusable
  // view on its own, but only TvFocusablePressable reports where focus went.
  // Screens built from plain Pressables never snapped the pointer, so after
  // the first auto-hide the cursor simply never came back ("cursor not
  // showing on Android TV"). Now every D-pad press (a) re-shows the pointer
  // and (b) nudges it in the pressed direction unless a focus snap already
  // placed it on the newly focused control.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let nudgeTimer: ReturnType<typeof setTimeout> | null = null;
    let flashTimer: ReturnType<typeof setTimeout> | null = null;

    const sub = DeviceEventEmitter.addListener(ANDROID_TV_REMOTE_EVENT, (event: RemoteKeyEvent) => {
      const type = event?.eventType;
      if (!type) return;
      if (!tvModeRef.current) {
        tvModeRef.current = true;
        clearHideTimer();
      }
      pointerDetectedRef.current = true;

      if (type === 'select') {
        setVisible(true);
        setPressed(true);
        if (flashTimer) clearTimeout(flashTimer);
        flashTimer = setTimeout(() => setPressed(false), SELECT_FLASH_MS);
        return;
      }
      if (type !== 'up' && type !== 'down' && type !== 'left' && type !== 'right') return;

      const pressedAt = Date.now();
      setVisible(true);
      if (nudgeTimer) clearTimeout(nudgeTimer);
      nudgeTimer = setTimeout(() => {
        nudgeTimer = null;
        // A TvFocusablePressable already snapped the pointer for this press.
        if (lastFocusSnapAtRef.current >= pressedAt - 20) return;
        const { x, y } = positionRef.current;
        const dx = width * DPAD_STEP_FRACTION;
        const dy = height * DPAD_STEP_FRACTION;
        if (type === 'up') moveTo(x, y - dy);
        else if (type === 'down') moveTo(x, y + dy);
        else if (type === 'left') moveTo(x - dx, y);
        else moveTo(x + dx, y);
      }, FOCUS_SNAP_GRACE_MS);
    });

    return () => {
      sub.remove();
      if (nudgeTimer) clearTimeout(nudgeTimer);
      if (flashTimer) clearTimeout(flashTimer);
    };
  }, [clearHideTimer, height, moveTo, width]);

  const value = useMemo(
    () => ({
      position,
      visible,
      pressed,
      moveTo,
      syncFocusRef,
      onPointerActivity,
      setPressed,
    }),
    [moveTo, onPointerActivity, position, pressed, syncFocusRef, visible],
  );

  return <TvPointerContext.Provider value={value}>{children}</TvPointerContext.Provider>;
}

export const tvPointerColor = TV_FOCUS;
