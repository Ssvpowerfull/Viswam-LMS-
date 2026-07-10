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
import { Platform, type View } from 'react-native';

const TV_FOCUS = '#34d399';
const HIDE_AFTER_MS = 5000;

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

/** TV-only — snap the on-screen pointer to a focusable element. */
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
  width: number;
  height: number;
};

export function TvPointerProvider({ children, width, height }: ProviderProps) {
  const enabled = Platform.isTV;
  const [position, setPosition] = useState<Point>(() => ({
    x: Math.max(0, width / 2),
    y: Math.max(0, height / 2),
  }));
  const [visible, setVisible] = useState(enabled);
  const [pressed, setPressed] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearHideTimer = useCallback(() => {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  }, []);

  const scheduleHide = useCallback(() => {
    clearHideTimer();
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
      moveTo(x, y);
    },
    [moveTo],
  );

  const syncFocusRef = useCallback(
    (ref: RefObject<View | null>) => {
      ref.current?.measureInWindow((x, y, w, h) => {
        if (w <= 0 || h <= 0) return;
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

  if (!enabled) return <>{children}</>;

  return <TvPointerContext.Provider value={value}>{children}</TvPointerContext.Provider>;
}

export const tvPointerColor = TV_FOCUS;
