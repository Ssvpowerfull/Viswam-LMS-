import { BookOpen, Brain, ChevronRight, Sparkles, Sun } from "lucide-react";
import { Link } from "wouter";
import { isDesktopApp } from "@/lib/is-desktop-app";
import { cn } from "@/lib/utils";

export type DailyDoseRole = "student" | "teacher" | "admin";

function basePath(role: DailyDoseRole) {
  if (role === "teacher") return "/teacher/daily-dose";
  if (role === "admin") return "/admin/daily-dose";
  return "/student/daily-dose";
}

export function hubHref(role: DailyDoseRole) {
  return basePath(role);
}

type Props = {
  role: DailyDoseRole;
  className?: string;
};

export function DailyDoseHubScreen({ role, className }: Props) {
  const base = basePath(role);
  const desktop = isDesktopApp();

  return (
    <div
      className={cn(
        "vd-content relative overflow-hidden px-4 pb-24 sm:px-6",
        desktop ? "pt-3" : "pb-32 pt-5",
        className,
      )}
    >
      <div
        className={cn(
          "pointer-events-none absolute rounded-full opacity-60 blur-3xl",
          desktop
            ? "-top-16 left-0 h-48 w-72"
            : "-top-20 left-1/2 h-64 w-[120%] -translate-x-1/2",
        )}
        style={{ background: "radial-gradient(circle, rgba(16,185,129,0.22) 0%, transparent 70%)" }}
      />

      <header className={cn("relative", desktop ? "mb-4 text-left" : "mb-6 text-center")}>
        <div
          className={cn(
            "mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-emerald-600 shadow-lg shadow-emerald-900/15",
            desktop ? "" : "mx-auto mb-3",
          )}
        >
          <Sun className="h-6 w-6 text-white" />
        </div>
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-700">Daily learning</p>
        <h1 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl" style={{ color: "var(--m-text)" }}>
          Daily Dose
        </h1>
        <p
          className={cn(
            "mt-1.5 text-sm leading-relaxed",
            desktop ? "max-w-xl" : "mx-auto mt-2 max-w-sm",
          )}
          style={{ color: "var(--m-text-muted)" }}
        >
          Fresh vocabulary and a brain teaser every 24 hours — pick one to begin.
        </p>
      </header>

      <div
        className={cn(
          "relative space-y-4",
          desktop ? "max-w-3xl grid grid-cols-1 gap-4 sm:grid-cols-2 sm:space-y-0" : "mx-auto max-w-md",
        )}
      >
        <Link href={`${base}/word`} className={desktop ? "block h-full" : undefined}>
          <button
            type="button"
            className="group relative w-full overflow-hidden rounded-3xl border text-left shadow-md transition-transform active:scale-[0.98]"
            style={{ borderColor: "rgba(245,158,11,0.35)", background: "var(--m-surface)" }}
          >
            <div className="absolute inset-0 bg-gradient-to-br from-amber-400/25 via-orange-500/10 to-transparent" />
            <div className="relative flex items-center gap-4 p-5">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 shadow-md">
                <BookOpen className="h-7 w-7 text-white" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-lg font-black" style={{ color: "var(--m-text)" }}>
                  Word of the Day
                </p>
                <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--m-text-muted)" }}>
                  Learn a new word with meanings, examples & more
                </p>
              </div>
              <ChevronRight className="h-6 w-6 shrink-0 text-amber-600 transition-transform group-hover:translate-x-0.5" />
            </div>
          </button>
        </Link>

        <Link href={`${base}/question`} className={desktop ? "block h-full" : undefined}>
          <button
            type="button"
            className="group relative w-full overflow-hidden rounded-3xl border text-left shadow-md transition-transform active:scale-[0.98]"
            style={{ borderColor: "rgba(16,185,129,0.35)", background: "var(--m-surface)" }}
          >
            <div className="absolute inset-0 bg-gradient-to-br from-emerald-400/20 via-teal-600/10 to-transparent" />
            <div className="relative flex items-center gap-4 p-5">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-800 shadow-md">
                <Brain className="h-7 w-7 text-white" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-lg font-black" style={{ color: "var(--m-text)" }}>
                  Question of the Day
                </p>
                <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--m-text-muted)" }}>
                  Think timer challenge — answer unlocks when time ends
                </p>
              </div>
              <ChevronRight className="h-6 w-6 shrink-0 text-emerald-700 transition-transform group-hover:translate-x-0.5" />
            </div>
          </button>
        </Link>

        <div
          className={cn(
            "flex items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-xs font-medium",
            desktop ? "sm:col-span-2" : "",
          )}
          style={{ borderColor: "var(--m-border)", background: "var(--m-stats-strip-bg)", color: "var(--m-text-muted)" }}
        >
          <Sparkles className="h-4 w-4 text-amber-500" />
          New content rotates every 24 hours for all schools
        </div>
      </div>
    </div>
  );
}
