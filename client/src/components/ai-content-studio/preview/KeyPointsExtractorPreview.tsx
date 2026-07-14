import { useMemo, useState } from "react";
import {
  BookOpen,
  Brain,
  Lightbulb,
  Link2,
  Star,
  Target,
} from "lucide-react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { MicroscopeIllustration } from "../illustrations";
import {
  DIFFICULTY_STYLES,
  EXAM_FREQ_STYLES,
  IMPORTANCE_STYLES,
  type KeyPoint,
  type KeyPointsContent,
  labelDifficulty,
  labelExamFrequency,
  labelImportance,
  normalizeKeyPoint,
  sortKeyPoints,
} from "@/lib/key-points-types";

function PointCard({ point, index }: { point: KeyPoint; index: number }) {
  const imp = point.importance as keyof typeof IMPORTANCE_STYLES;
  const freq = point.examFrequency as keyof typeof EXAM_FREQ_STYLES;
  const diff = point.difficulty as keyof typeof DIFFICULTY_STYLES;

  return (
    <motion.article
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.04, duration: 0.35 }}
      className="overflow-hidden rounded-[24px] border border-teal-200/70 bg-white shadow-[0_8px_30px_rgba(15,23,42,0.06)]"
    >
      <div className="h-1.5 w-full bg-gradient-to-r from-teal-500 via-emerald-500 to-cyan-500" />

      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-600 text-sm font-extrabold text-white shadow-md">
              {point.pointNumber ?? index + 1}
            </span>
            <div>
              <h3 className="text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">
                {point.title}
              </h3>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {point.importance ? (
                  <span
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase",
                      IMPORTANCE_STYLES[imp] || "bg-slate-100 text-slate-700",
                    )}
                  >
                    {labelImportance(point.importance)}
                  </span>
                ) : null}
                {point.examFrequency ? (
                  <span
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase",
                      EXAM_FREQ_STYLES[freq] || "bg-slate-100 text-slate-700",
                    )}
                  >
                    {labelExamFrequency(point.examFrequency)}
                  </span>
                ) : null}
                {point.difficulty ? (
                  <span
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase",
                      DIFFICULTY_STYLES[diff] || "bg-slate-100 text-slate-700",
                    )}
                  >
                    {labelDifficulty(point.difficulty)}
                  </span>
                ) : null}
              </div>
            </div>
          </div>
          <Star className="h-5 w-5 shrink-0 text-amber-400" />
        </div>

        <p className="mt-4 text-sm leading-[1.8] text-slate-700 sm:text-[15px]">{point.description}</p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {point.rememberTip ? (
            <div className="rounded-2xl border border-fuchsia-100 bg-fuchsia-50/60 p-4">
              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-fuchsia-700">
                <Brain className="h-3.5 w-3.5" />
                Remember tip
              </div>
              <p className="text-sm leading-relaxed text-fuchsia-950">{point.rememberTip}</p>
            </div>
          ) : null}

          {point.example ? (
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4">
              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                <BookOpen className="h-3.5 w-3.5" />
                Example
              </div>
              <p className="text-sm leading-relaxed text-emerald-950">{point.example}</p>
            </div>
          ) : null}
        </div>

        {point.relatedConcept ? (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-sm text-slate-700">
            <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
            <span>
              <span className="font-semibold text-slate-900">Related: </span>
              {point.relatedConcept}
            </span>
          </div>
        ) : null}
      </div>
    </motion.article>
  );
}

type KeyPointsExtractorPreviewProps = {
  content: KeyPointsContent;
  meta?: {
    classNumber?: string;
    subject?: string;
    topic?: string;
    subtopic?: string;
  };
};

export function KeyPointsExtractorPreview({ content, meta }: KeyPointsExtractorPreviewProps) {
  const [filter, setFilter] = useState<string>("all");

  const points = useMemo(() => {
    const raw = content.points || [];
    return sortKeyPoints(raw.map((p, i) => normalizeKeyPoint(p, i)));
  }, [content.points]);

  const stats = useMemo(() => {
    const byImp = { high: 0, medium: 0, low: 0 };
    const byFreq = { frequently_asked: 0, important: 0, revision: 0 };
    for (const p of points) {
      if (p.importance && p.importance in byImp) byImp[p.importance as keyof typeof byImp] += 1;
      if (p.examFrequency && p.examFrequency in byFreq) {
        byFreq[p.examFrequency as keyof typeof byFreq] += 1;
      }
    }
    return { byImp, byFreq, total: points.length };
  }, [points]);

  const filtered =
    filter === "all"
      ? points
      : filter.startsWith("imp:")
        ? points.filter((p) => p.importance === filter.replace("imp:", ""))
        : filter.startsWith("freq:")
          ? points.filter((p) => p.examFrequency === filter.replace("freq:", ""))
          : points;

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-[28px] border border-teal-200/60 bg-gradient-to-br from-teal-600 via-emerald-600 to-cyan-600 p-6 text-white shadow-[0_20px_60px_rgba(13,148,136,0.32)] sm:p-8">
        <div className="pointer-events-none absolute -right-8 -top-8 opacity-25">
          <MicroscopeIllustration className="h-44 w-44" />
        </div>
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_15%_85%,rgba(255,255,255,0.12),transparent_50%)]" />

        <div className="relative">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] backdrop-blur-sm">
            <Target className="h-3.5 w-3.5" />
            Key Points Extractor
          </span>

          <h2 className="mt-4 text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl lg:text-4xl">
            {content.title}
          </h2>

          {(meta?.classNumber || meta?.subject || meta?.topic) && (
            <div className="mt-4 flex flex-wrap gap-2">
              {meta.classNumber ? (
                <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur-sm">
                  Class {meta.classNumber}
                </span>
              ) : null}
              {meta.subject ? (
                <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur-sm">
                  {meta.subject}
                </span>
              ) : null}
              {meta.topic ? (
                <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur-sm">
                  {meta.topic}
                </span>
              ) : null}
              {meta.subtopic ? (
                <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white/90 backdrop-blur-sm">
                  {meta.subtopic}
                </span>
              ) : null}
            </div>
          )}

          <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: "Key points", value: stats.total },
              { label: "High priority", value: stats.byImp.high },
              { label: "Frequently asked", value: stats.byFreq.frequently_asked },
              { label: "Revision", value: stats.byFreq.revision },
            ].map((s) => (
              <div
                key={s.label}
                className="rounded-2xl border border-white/20 bg-black/10 px-3 py-2.5 backdrop-blur-sm"
              >
                <p className="text-[10px] font-bold uppercase tracking-wider text-white/70">{s.label}</p>
                <p className="text-xl font-extrabold">{s.value}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 rounded-[20px] border border-slate-200/80 bg-white p-4 shadow-sm">
        <button
          type="button"
          onClick={() => setFilter("all")}
          className={cn(
            "rounded-full px-3 py-1.5 text-xs font-bold transition",
            filter === "all" ? "bg-teal-700 text-white" : "bg-slate-100 text-slate-600",
          )}
        >
          All ({stats.total})
        </button>
        {(["high", "medium", "low"] as const).map((imp) =>
          stats.byImp[imp] > 0 ? (
            <button
              key={imp}
              type="button"
              onClick={() => setFilter(`imp:${imp}`)}
              className={cn(
                "rounded-full px-3 py-1.5 text-xs font-bold transition",
                filter === `imp:${imp}` ? "bg-teal-700 text-white" : IMPORTANCE_STYLES[imp],
              )}
            >
              {labelImportance(imp)} ({stats.byImp[imp]})
            </button>
          ) : null,
        )}
        {(["frequently_asked", "important", "revision"] as const).map((freq) =>
          stats.byFreq[freq] > 0 ? (
            <button
              key={freq}
              type="button"
              onClick={() => setFilter(`freq:${freq}`)}
              className={cn(
                "rounded-full px-3 py-1.5 text-xs font-bold transition",
                filter === `freq:${freq}` ? "bg-teal-700 text-white" : EXAM_FREQ_STYLES[freq],
              )}
            >
              {labelExamFrequency(freq)} ({stats.byFreq[freq]})
            </button>
          ) : null,
        )}
      </div>

      <div className="space-y-4">
        {filtered.map((p, i) => (
          <PointCard key={`${p.pointNumber}-${i}`} point={p} index={i} />
        ))}
      </div>

      <div className="rounded-[20px] border border-teal-100 bg-gradient-to-br from-teal-50/50 to-white p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-teal-900">
          <Lightbulb className="h-4 w-4" />
          Exam revision sheet — {stats.total} grounded key points
        </div>
        <p className="mt-1 text-xs text-teal-800/80">
          Filter by importance or exam frequency. Each point includes a memory tip, textbook example, and related concept.
        </p>
      </div>
    </div>
  );
}
