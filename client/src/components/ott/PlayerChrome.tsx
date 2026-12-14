import { type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** Keep navigation outside the video/iframe so it is always visible and clickable. */
export function PlayerChrome({
  title,
  onClose,
  children,
  controls,
  headerRight,
  className,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  controls?: ReactNode;
  /** Extra header actions on the right (e.g. the Windows app Cast button). */
  headerRight?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex h-full min-h-0 w-full flex-col overflow-hidden bg-black", className)}>
      <div className="flex shrink-0 items-center gap-3 border-b border-white/10 bg-slate-950 px-4 py-3">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-2 text-sm font-bold text-white hover:bg-white/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
          aria-label="Go back"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden />
          Back
        </button>
        <DialogTitle className="min-w-0 flex-1 truncate text-sm font-medium text-white/90">
          {title}
        </DialogTitle>
        {headerRight}
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden bg-black">{children}</div>
      {controls ? <div className="shrink-0 border-t border-white/10 bg-slate-950">{controls}</div> : null}
    </div>
  );
}
