import { LoadError } from "@/components/LoadError";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Brain, Lightbulb, Loader2, Play, RotateCcw, Sparkles } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import {
  dailyDoseApiLabel,
  fetchTodayDailyDose,
  type DailyDoseEntry,
} from "@/lib/daily-dose-api";
import { DailyDoseCountdown } from "@/components/daily-dose/DailyDoseCountdown";
import { hubHref, type DailyDoseRole } from "@/components/daily-dose/DailyDoseHubScreen";

type Phase = "idle" | "thinking" | "revealed";

type Props = {
  role: DailyDoseRole;
  className?: string;
};

export function QuestionOfTheDayView({ role, className }: Props) {
  const [loading, setLoading] = useState(true);
  const [question, setQuestion] = useState<DailyDoseEntry | null>(null);
  const [secondsUntilNext, setSecondsUntilNext] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [secondsLeft, setSecondsLeft] = useState(30);
  const [revealedAnswer, setRevealedAnswer] = useState("");
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const thinkSeconds = question?.thinkSeconds ?? 30;

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearTimer(), [clearTimer]);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    const result = await fetchTodayDailyDose({ type: "question" });
    if (!result.error) {
      const q = result.data?.question ?? null;
      setQuestion(q);
      setSecondsUntilNext(result.data?.secondsUntilNext ?? q?.secondsUntilNext ?? 0);
    }
    if (result.error === "not_found") {
      setLoadError(`Daily Dose is not available on ${dailyDoseApiLabel()} yet.`);
    } else if (result.error === "unauthorized") {
      setLoadError("Please sign in again.");
    } else if (result.error) {
      setLoadError("Could not load Question of the Day.");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
    const id = setInterval(() => void load(), 60_000);
    return () => clearInterval(id);
  }, [load]);

  useEffect(() => {
    setSecondsLeft(thinkSeconds);
    setPhase("idle");
    setRevealedAnswer("");
    clearTimer();
  }, [question?.id, thinkSeconds, clearTimer]);

  const [revealError, setRevealError] = useState("");
  const revealAnswer = async () => {
    setRevealError("");
    setRevealedAnswer("");
    const result = await fetchTodayDailyDose({ type: "question", revealAnswer: true });
    if (result.error) {
      setRevealError("Could not load the answer. Check your connection and try again.");
      return;
    }
    setRevealedAnswer(result.data?.question?.answer || "No answer was added for this question.");
  };

  const startThinking = () => {
    clearTimer();
    setPhase("thinking");
    setSecondsLeft(thinkSeconds);
    timerRef.current = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearTimer();
          setPhase("revealed");
          void revealAnswer();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const reset = () => {
    clearTimer();
    setPhase("idle");
    setSecondsLeft(thinkSeconds);
    setRevealedAnswer("");
  };

  const progress = thinkSeconds > 0 ? ((thinkSeconds - secondsLeft) / thinkSeconds) * 100 : 100;

  return (
    <div className={`min-h-[80vh] ${className || ""}`}>
      <div
        className="absolute inset-x-0 top-0 h-56 pointer-events-none opacity-90"
        style={{
          background: "linear-gradient(180deg, rgba(16,185,129,0.18) 0%, transparent 100%)",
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

        {loadError ? <LoadError className="mb-4" message={loadError} onRetry={() => void load()} /> : null}

        {loading ? (
          <div className="flex justify-center py-24">
            <Loader2 className="h-8 w-8 animate-spin" style={{ color: "var(--m-accent)" }} />
          </div>
        ) : loadError && !question?.question ? null : !question?.question ? (
          <div className="rounded-3xl border p-10 text-center" style={{ borderColor: "var(--m-border)", background: "var(--m-surface)" }}>
            <Sparkles className="mx-auto h-10 w-10 text-emerald-600 mb-3" />
            <p className="font-semibold" style={{ color: "var(--m-text)" }}>No question scheduled right now</p>
            <p className="text-sm mt-1" style={{ color: "var(--m-text-muted)" }}>
              A new challenge appears every 24 hours.
            </p>
          </div>
        ) : (
          <div className="mx-auto max-w-lg">
            <div
              className="rounded-3xl border overflow-hidden shadow-xl"
              style={{ borderColor: "rgba(16,185,129,0.35)", background: "var(--m-surface)" }}
            >
              <div
                className="px-6 py-8 text-center"
                style={{
                  background: "linear-gradient(145deg, #0f766e 0%, #0B1F3A 70%)",
                }}
              >
                <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-white/90">
                  <Brain className="h-3.5 w-3.5" />
                  Question of the Day
                </div>
                <p className="mt-6 whitespace-pre-line text-xl sm:text-2xl font-bold leading-snug text-white">
                  {question.question}
                </p>
              </div>

              <div className="p-6 sm:p-8">
                {phase === "idle" ? (
                  <div className="text-center py-4">
                    <p className="text-sm mb-6 leading-relaxed" style={{ color: "var(--m-text-muted)" }}>
                      Take a moment to think. You have{" "}
                      <strong style={{ color: "var(--m-text)" }}>{thinkSeconds} seconds</strong> before the answer
                      is revealed.
                    </p>
                    <Button
                      type="button"
                      onClick={startThinking}
                      className="h-12 rounded-full px-8 text-base font-bold gap-2 shadow-md"
                    >
                      <Play className="h-5 w-5" />
                      Start thinking
                    </Button>
                  </div>
                ) : null}

                {phase === "thinking" ? (
                  <div className="flex flex-col items-center py-4">
                    <div className="relative flex h-40 w-40 items-center justify-center">
                      <div
                        className="absolute inset-0 rounded-full"
                        style={{
                          background: `conic-gradient(#10b981 ${progress}%, rgba(16,185,129,0.12) ${progress}%)`,
                        }}
                      />
                      <div
                        className="absolute inset-2 rounded-full flex items-center justify-center"
                        style={{ background: "var(--m-surface)" }}
                      >
                        <span className="text-5xl font-black tabular-nums text-emerald-600">{secondsLeft}</span>
                      </div>
                    </div>
                    <p className="mt-6 text-sm font-medium" style={{ color: "var(--m-text-muted)" }}>
                      Think carefully…
                    </p>
                  </div>
                ) : null}

                {phase === "revealed" ? (
                  <div
                    className="rounded-2xl border px-5 py-5 animate-in fade-in slide-in-from-bottom-3 duration-500"
                    style={{
                      borderColor: "rgba(245,158,11,0.35)",
                      background: "linear-gradient(135deg, rgba(245,158,11,0.12), rgba(255,255,255,0.6))",
                    }}
                  >
                    <div className="flex items-center gap-2 text-amber-700 mb-3">
                      <Lightbulb className="h-5 w-5" />
                      <span className="text-xs font-bold uppercase tracking-wide">Answer</span>
                    </div>
                    {revealError ? (
                      <LoadError message={revealError} onRetry={() => void revealAnswer()} />
                    ) : (
                      <p className="whitespace-pre-line text-lg font-semibold leading-relaxed" style={{ color: "var(--m-text)" }}>
                        {revealedAnswer || "Loading answer…"}
                      </p>
                    )}
                    <Button type="button" variant="outline" size="sm" className="mt-5 gap-2 rounded-full" onClick={reset}>
                      <RotateCcw className="h-4 w-4" />
                      Try again
                    </Button>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
