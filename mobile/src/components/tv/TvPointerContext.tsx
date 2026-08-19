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
import { Platform, useWindowDimensions, type View } from 'react-native';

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
  const pointerDetectedRef = useRef(Platform.isTV);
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

  return <TvPointerContext.Provider value={value}>{children}</TvPointerContext.Provider>;
}

export const tvPointerColor = TV_FOCUS;
