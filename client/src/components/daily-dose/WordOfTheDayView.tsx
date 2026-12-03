import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, BookOpen, Loader2, Sparkles } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import {
  dailyDoseApiLabel,
  fetchTodayDailyDose,
  type DailyDoseEntry,
} from "@/lib/daily-dose-api";
import { DailyDoseCountdown } from "@/components/daily-dose/DailyDoseCountdown";
import { hubHref, type DailyDoseRole } from "@/components/daily-dose/DailyDoseHubScreen";

type Props = {
  role: DailyDoseRole;
  className?: string;
};

export function WordOfTheDayView({ role, className }: Props) {
  const [loading, setLoading] = useState(true);
  const [word, setWord] = useState<DailyDoseEntry | null>(null);
  const [secondsUntilNext, setSecondsUntilNext] = useState(0);
  const [loadError, setLoadError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    const result = await fetchTodayDailyDose({ type: "word" });
    setWord(result.data?.word ?? null);
    setSecondsUntilNext(result.data?.secondsUntilNext ?? result.data?.word?.secondsUntilNext ?? 0);
    if (result.error === "not_found") {
      setLoadError(`Daily Dose is not available on ${dailyDoseApiLabel()} yet.`);
    } else if (result.error === "unauthorized") {
      setLoadError("Please sign in again.");
    } else if (result.error) {
      setLoadError("Could not load Word of the Day.");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
    const id = setInterval(() => void load(), 60_000);
    return () => clearInterval(id);
  }, [load]);

  return (
    <div className={`relative min-h-[80vh] ${className || ""}`}>
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-64 opacity-90"
        style={{
          background: "linear-gradient(180deg, rgba(245,158,11,0.2) 0%, rgba(234,88,12,0.06) 40%, transparent 100%)",
        }}
      />

      <div className="relative vd-content px-4 pb-32 pt-4 sm:px-6">
        <Link href={hubHref(role)}>
          <button
            type="button"
            className="mb-4 inline-flex items-center gap-2 text-sm font-semibold"
            style={{ color: "var(--m-text-muted)" }}
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Daily Dose
          </button>
        </Link>

        <DailyDoseCountdown secondsUntilNext={secondsUntilNext} className="mb-5" />

        {loadError ? (
          <div className="mb-4 rounded-2xl border px-4 py-3 text-sm" style={{ borderColor: "var(--m-border)", color: "var(--m-text-muted)" }}>
            {loadError}
          </div>
        ) : null}

        {loading ? (
          <div className="flex justify-center py-24">
            <Loader2 className="h-8 w-8 animate-spin" style={{ color: "var(--m-accent)" }} />
          </div>
        ) : !word ? (
          <div className="mx-auto max-w-lg rounded-3xl border p-10 text-center shadow-sm" style={{ borderColor: "var(--m-border)", background: "var(--m-surface)" }}>
            <Sparkles className="mx-auto h-10 w-10 text-amber-500 mb-3" />
            <p className="font-semibold" style={{ color: "var(--m-text)" }}>No word scheduled right now</p>
            <p className="text-sm mt-1" style={{ color: "var(--m-text-muted)" }}>
              Check back when the next 24-hour slot begins.
            </p>
          </div>
        ) : (
          <div className="mx-auto max-w-lg">
            <article className="overflow-hidden rounded-3xl border shadow-xl" style={{ borderColor: "rgba(245,158,11,0.3)", background: "var(--m-surface)" }}>
              <div
                className="relative px-6 py-10 text-center"
                style={{
                  background: "linear-gradient(145deg, #f59e0b 0%, #ea580c 45%, #9a3412 100%)",
                }}
              >
                <div className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full bg-white/10 blur-2xl" />
                <div className="pointer-events-none absolute -bottom-10 -left-6 h-28 w-28 rounded-full bg-amber-200/20 blur-xl" />
                <div className="relative inline-flex items-center gap-2 rounded-full bg-white/20 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-white/95 backdrop-blur-sm">
                  <BookOpen className="h-3.5 w-3.5" />
                  Word of the Day
                </div>
                {word.heading ? (
                  <p className="relative mt-5 text-xs font-bold uppercase tracking-[0.25em] text-amber-100/90">
                    {word.heading}
                  </p>
                ) : null}
                <h2 className="relative mt-3 text-5xl sm:text-6xl font-black tracking-tight text-white drop-shadow-sm">
                  {word.word}
                </h2>
              </div>

              <div className="space-y-4 p-6 sm:p-8">
                {(word.detailFields || []).map((field, i) => (
                  <div
                    key={`${field.label}-${i}`}
                    className="rounded-2xl border px-5 py-4 transition-colors"
                    style={{
                      borderColor: "var(--m-border)",
                      background: "linear-gradient(135deg, rgba(245,158,11,0.06) 0%, var(--m-stats-strip-bg) 100%)",
                    }}
                  >
                    <p className="whitespace-pre-line text-[11px] font-bold uppercase tracking-wide text-amber-700">{field.label}</p>
                    <p className="mt-2 whitespace-pre-line text-base leading-relaxed font-medium" style={{ color: "var(--m-text)" }}>
                      {field.details}
                    </p>
                  </div>
                ))}
              </div>
            </article>
          </div>
        )}

        <div className="mt-6 flex justify-center">
          <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={() => void load()}>
            Refresh
          </Button>
        </div>
      </div>
    </div>
  );
}
