import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";

const HIDE_MS = 2800;

/** Netflix-style chrome: full-bleed video, Back overlay that auto-hides. */
export function PlayerChrome({
  title,
  onClose,
  children,
  className,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}) {
  const [chromeVisible, setChromeVisible] = useState(true);
  const hideTimerRef = useRef<number | null>(null);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current != null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const scheduleHide = useCallback(() => {
    clearHideTimer();
    hideTimerRef.current = window.setTimeout(() => {
      setChromeVisible(false);
      hideTimerRef.current = null;
    }, HIDE_MS);
  }, [clearHideTimer]);

  const revealChrome = useCallback(() => {
    setChromeVisible(true);
    scheduleHide();
  }, [scheduleHide]);

  useEffect(() => {
    revealChrome();
    return clearHideTimer;
  }, [revealChrome, clearHideTimer]);

  return (
    <div
      className={cn("relative h-full min-h-0 w-full overflow-hidden bg-black", className)}
      onMouseMove={revealChrome}
      onMouseLeave={() => {
        clearHideTimer();
        setChromeVisible(false);
      }}
      onTouchStart={revealChrome}
    >
      {/* Full-bleed stage — nothing permanently covers the video. */}
      <div className="absolute inset-0 overflow-hidden bg-black">{children}</div>

      <div
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 z-50 flex items-center gap-3 bg-gradient-to-b from-black/90 via-black/55 to-transparent px-4 py-3 transition-opacity duration-300",
          chromeVisible ? "opacity-100" : "opacity-0",
        )}
      >
        <button
          type="button"
          onClick={onClose}
          className="pointer-events-auto inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-2 text-sm font-bold text-white hover:bg-white/25"
          aria-label="Go back"
          tabIndex={chromeVisible ? 0 : -1}
        >
          <ArrowLeft className="h-5 w-5" />
          Back
        </button>
        <p className="pointer-events-none min-w-0 flex-1 truncate text-sm font-medium text-white/90">
          {title}
        </p>
      </div>
    </div>
  );
}
