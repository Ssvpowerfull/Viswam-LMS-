import { useMemo, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import {
  AlignLeft,
  ArrowDownUp,
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  ChevronDown,
  CircleDot,
  ClipboardList,
  Eye,
  EyeOff,
  FileQuestion,
  GitCompare,
  ListChecks,
  MessageSquareQuote,
  PenLine,
  Scale,
  Sparkles,
  ToggleLeft,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import { TargetIllustration } from "../illustrations";
import {
  formatCorrectAnswer,
  normalizeQaType,
  qaTypeLabel,
  QA_QUESTION_TYPES,
  type SmartQaContent,
  type SmartQaQuestion,
  QA_DIFFICULTY_STYLES,
} from "@/lib/smart-qa-types";

type TypeMeta = {
  icon: LucideIcon;
  gradient: string;
  glow: string;
  ring: string;
  iconColor: string;
  chip: string;
  stripe: string;
};

const TYPE_META: Record<string, TypeMeta> = {
  mcq: {
    icon: CircleDot,
    gradient: "from-violet-600 to-purple-600",
    glow: "bg-violet-400/20",
    ring: "ring-violet-200/80",
    iconColor: "text-violet-600",
    chip: "bg-violet-100 text-violet-800",
    stripe: "from-violet-500 via-purple-500 to-fuchsia-500",
  },
  true_false: {
    icon: ToggleLeft,
    gradient: "from-sky-600 to-blue-600",
    glow: "bg-sky-400/20",
    ring: "ring-sky-200/80",
    iconColor: "text-sky-600",
    chip: "bg-sky-100 text-sky-800",
    stripe: "from-sky-500 via-blue-500 to-indigo-500",
  },
  fill_blank: {
    icon: PenLine,
    gradient: "from-indigo-600 to-violet-600",
    glow: "bg-indigo-400/20",
    ring: "ring-indigo-200/80",
    iconColor: "text-indigo-600",
    chip: "bg-indigo-100 text-indigo-800",
    stripe: "from-indigo-500 via-violet-500 to-purple-500",
  },
  match_following: {
    icon: GitCompare,
    gradient: "from-cyan-600 to-teal-600",
    glow: "bg-cyan-400/20",
    ring: "ring-cyan-200/80",
    iconColor: "text-cyan-600",
    chip: "bg-cyan-100 text-cyan-800",
    stripe: "from-cyan-500 via-teal-500 to-emerald-500",
  },
  short_answer: {
    icon: MessageSquareQuote,
    gradient: "from-emerald-600 to-green-600",
    glow: "bg-emerald-400/20",
    ring: "ring-emerald-200/80",
    iconColor: "text-emerald-600",
    chip: "bg-emerald-100 text-emerald-800",
    stripe: "from-emerald-500 via-green-500 to-lime-500",
  },
  long_answer: {
    icon: AlignLeft,
    gradient: "from-teal-600 to-cyan-600",
    glow: "bg-teal-400/20",
    ring: "ring-teal-200/80",
    iconColor: "text-teal-600",
    chip: "bg-teal-100 text-teal-800",
    stripe: "from-teal-500 via-cyan-500 to-sky-500",
  },
  explain: {
    icon: BookOpenCheck,
    gradient: "from-fuchsia-600 to-pink-600",
    glow: "bg-fuchsia-400/20",
    ring: "ring-fuchsia-200/80",
    iconColor: "text-fuchsia-600",
    chip: "bg-fuchsia-100 text-fuchsia-800",
    stripe: "from-fuchsia-500 via-pink-500 to-rose-500",
  },
  case_based: {
    icon: FileQuestion,
    gradient: "from-orange-600 to-amber-600",
    glow: "bg-orange-400/20",
    ring: "ring-orange-200/80",
    iconColor: "text-orange-600",
    chip: "bg-orange-100 text-orange-900",
    stripe: "from-orange-500 via-amber-500 to-yellow-500",
  },
  assertion_reason: {
    icon: Scale,
    gradient: "from-rose-600 to-red-600",
    glow: "bg-rose-400/20",
    ring: "ring-rose-200/80",
    iconColor: "text-rose-600",
    chip: "bg-rose-100 text-rose-800",
    stripe: "from-rose-500 via-red-500 to-orange-500",
  },
  sequence: {
    icon: ArrowDownUp,
    gradient: "from-amber-600 to-orange-600",
    glow: "bg-amber-400/20",
    ring: "ring-amber-200/80",
    iconColor: "text-amber-600",
    chip: "bg-amber-100 text-amber-900",
    stripe: "from-amber-500 via-orange-500 to-red-500",
  },
};

const FALLBACK_META: TypeMeta = {
  icon: ListChecks,
  gradient: "from-slate-600 to-slate-700",
  glow: "bg-slate-400/15",
  ring: "ring-slate-200/80",
  iconColor: "text-slate-600",
  chip: "bg-slate-100 text-slate-800",
  stripe: "from-slate-500 to-slate-600",
};

function metaFor(type: string): TypeMeta {
  return TYPE_META[type] || FALLBACK_META;
}

function AnswerPanel({ label, children, variant = "answer" }: { label: string; children: ReactNode; variant?: "answer" | "explain" }) {
  return (
    <div
      className={cn(
        "mt-4 overflow-hidden rounded-2xl border",
        variant === "answer"
          ? "border-emerald-200/80 bg-gradient-to-br from-emerald-50/95 via-white to-teal-50/40"
          : "border-amber-200/80 bg-gradient-to-br from-amber-50/90 via-white to-orange-50/30",
      )}
    >
      <div
        className={cn(
          "flex items-center gap-2 px-4 py-2 text-[11px] font-bold uppercase tracking-wider",
          variant === "answer" ? "bg-emerald-100/80 text-emerald-800" : "bg-amber-100/80 text-amber-900",
        )}
      >
        {variant === "answer" ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
        {label}
      </div>
      <div className="px-4 py-3 text-sm leading-relaxed text-slate-800">{children}</div>
    </div>
  );
}

function RubricPanel({ points }: { points: string[] }) {
  return (
    <div className="mt-3 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4">
      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Marking rubric</p>
      <ul className="mt-2.5 space-y-2">
        {points.map((p, i) => (
          <li key={p} className="flex gap-2.5 text-sm text-slate-700">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[10px] font-bold text-emerald-700">
              {i + 1}
            </span>
            {p}
          </li>
        ))}
      </ul>
    </div>
  );
}

function McqOptions({ q }: { q: SmartQaQuestion }) {
  if (!Array.isArray(q.options) || !q.options.length) return null;
  return (
    <ul className="mt-4 space-y-2.5">
      {q.options.map((opt, oi) => {
        const correct =
          opt === q.correctAnswer ||
          (Array.isArray(q.correctAnswer) && q.correctAnswer.includes(opt));
        return (
          <li
            key={`${opt}-${oi}`}
            className={cn(
              "group flex items-center gap-3 rounded-2xl border px-4 py-3.5 transition-shadow",
              correct
                ? "border-emerald-300/80 bg-gradient-to-r from-emerald-50 to-white shadow-sm shadow-emerald-100/50"
                : "border-slate-200/80 bg-white hover:border-slate-300",
            )}
          >
            <span
              className={cn(
                "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold",
                correct ? "bg-emerald-600 text-white shadow-md shadow-emerald-200" : "bg-slate-100 text-slate-600",
              )}
            >
              {String.fromCharCode(65 + oi)}
            </span>
            <span className={cn("flex-1 text-sm leading-snug", correct ? "font-semibold text-emerald-950" : "text-slate-700")}>
              {opt}
            </span>
            {correct ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" /> : null}
          </li>
        );
      })}
    </ul>
  );
}

function TrueFalseOptions({ q }: { q: SmartQaQuestion }) {
  return (
    <div className="mt-4 grid grid-cols-2 gap-3">
      {["True", "False"].map((opt) => {
        const selected = String(q.correctAnswer).toLowerCase() === opt.toLowerCase();
        return (
          <div
            key={opt}
            className={cn(
              "relative overflow-hidden rounded-2xl border px-4 py-5 text-center transition-all",
              selected
                ? "border-emerald-300 bg-gradient-to-br from-emerald-50 to-white shadow-md shadow-emerald-100/60"
                : "border-slate-200 bg-white",
            )}
          >
            {selected ? (
              <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-400 to-teal-500" />
            ) : null}
            <p className={cn("text-lg font-extrabold", selected ? "text-emerald-800" : "text-slate-500")}>{opt}</p>
            {selected ? (
              <p className="mt-1 text-[10px] font-bold uppercase tracking-wider text-emerald-600">Correct</p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function FillBlankPrompt({ q }: { q: SmartQaQuestion }) {
  if (!q.question) return null;
  const fill =
    Array.isArray(q.correctAnswer) ? q.correctAnswer[0] : String(q.correctAnswer || "").split("|")[0] || "···";
  return (
    <p className="mt-4 text-base font-medium leading-[1.9] text-slate-900">
      {q.question.split(/(_{2,}|\.{3,})/).map((part, i) =>
        /^_{2,}$|\.{3,}/.test(part) ? (
          <span
            key={i}
            className="mx-1 inline-flex min-w-[6rem] items-center justify-center rounded-lg border-2 border-dashed border-indigo-300 bg-indigo-50/80 px-3 py-0.5 text-sm font-bold text-indigo-700"
          >
            {fill}
          </span>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </p>
  );
}

function MatchFollowingGrid({ q }: { q: SmartQaQuestion }) {
  if (!Array.isArray(q.pairs) || !q.pairs.length) return null;
  return (
    <div className="mt-4 space-y-2">
      {q.pairs.map((p, i) => (
        <div key={i} className="flex items-stretch gap-2 sm:gap-3">
          <div className="flex flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/90 px-3 py-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-[10px] font-bold text-white">
              {i + 1}
            </span>
            <span className="text-sm font-medium text-slate-800">{p.left}</span>
          </div>
          <div className="flex items-center text-cyan-500">
            <ArrowRight className="h-4 w-4" />
          </div>
          <div className="flex flex-1 items-center gap-2 rounded-xl border border-cyan-200 bg-cyan-50/70 px-3 py-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-cyan-600 text-[10px] font-bold text-white">
              {String.fromCharCode(65 + i)}
            </span>
            <span className="text-sm text-cyan-950">{p.right}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function AssertionReasonBlocks({ q }: { q: SmartQaQuestion }) {
  return (
    <div className="mt-4 space-y-3">
      <div className="overflow-hidden rounded-2xl border border-rose-200/80">
        <div className="bg-gradient-to-r from-rose-100 to-rose-50 px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-rose-800">
          Assertion (A)
        </div>
        <p className="px-4 py-3 text-sm leading-relaxed text-rose-950">{q.assertion}</p>
      </div>
      <div className="overflow-hidden rounded-2xl border border-slate-200/80">
        <div className="bg-slate-100 px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-700">
          Reason (R)
        </div>
        <p className="px-4 py-3 text-sm leading-relaxed text-slate-800">{q.reason}</p>
      </div>
    </div>
  );
}

function CaseStudyBlock({ q }: { q: SmartQaQuestion }) {
  return (
    <div className="mt-4 space-y-3">
      <div className="relative overflow-hidden rounded-2xl border border-orange-200/80 bg-gradient-to-br from-orange-50/90 to-amber-50/50 p-5">
        <div className="absolute right-3 top-3 opacity-20">
          <FileQuestion className="h-12 w-12 text-orange-600" />
        </div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-orange-700">Case study</p>
        <p className="relative mt-2 text-sm leading-relaxed text-orange-950">{q.caseText}</p>
      </div>
      {q.question ? (
        <p className="rounded-xl border border-orange-100 bg-white px-4 py-3 text-base font-semibold leading-relaxed text-slate-900">
          {q.question}
        </p>
      ) : null}
    </div>
  );
}

function SequenceList({ q }: { q: SmartQaQuestion }) {
  if (!Array.isArray(q.items) || !q.items.length) return null;
  const order = Array.isArray(q.correctOrder) ? q.correctOrder : q.items.map((it) => it.id || "");
  const byId = Object.fromEntries(q.items.map((it) => [it.id, it.text]));
  return (
    <ol className="mt-4 space-y-2">
      {order.map((id, i) => (
        <li
          key={id || i}
          className="flex items-center gap-3 rounded-2xl border border-amber-200/70 bg-gradient-to-r from-amber-50/80 to-white px-4 py-3"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-xs font-bold text-white shadow-sm">
            {i + 1}
          </span>
          <span className="text-sm font-medium text-amber-950">{byId[id || ""] || id}</span>
        </li>
      ))}
    </ol>
  );
}

function QuestionBody({ q, showAnswers }: { q: SmartQaQuestion; showAnswers: boolean }) {
  const type = normalizeQaType(q.type) || "mcq";

  if (type === "mcq") return <McqOptions q={q} />;
  if (type === "true_false") return <TrueFalseOptions q={q} />;
  if (type === "fill_blank") return <FillBlankPrompt q={q} />;
  if (type === "match_following") return <MatchFollowingGrid q={q} />;
  if (type === "assertion_reason") return <AssertionReasonBlocks q={q} />;
  if (type === "case_based") return <CaseStudyBlock q={q} />;
  if (type === "sequence") return <SequenceList q={q} />;
  if (q.question) {
    return <p className="mt-4 text-base font-semibold leading-relaxed text-slate-900">{q.question}</p>;
  }
  return null;
}

function QuestionCard({
  q,
  index,
  showAnswers,
}: {
  q: SmartQaQuestion;
  index: number;
  showAnswers: boolean;
}) {
  const type = normalizeQaType(q.type) || "mcq";
  const meta = metaFor(type);
  const Icon = meta.icon;
  const [open, setOpen] = useState(true);
  const difficultyStyle =
    QA_DIFFICULTY_STYLES[q.difficulty as keyof typeof QA_DIFFICULTY_STYLES] ||
    "bg-slate-100 text-slate-700 border-slate-200";

  const needsAnswerPanel =
    showAnswers &&
    type !== "mcq" &&
    type !== "true_false" &&
    type !== "fill_blank" &&
    type !== "match_following" &&
    type !== "sequence" &&
    type !== "assertion_reason" &&
    q.correctAnswer;

  return (
    <motion.article
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.035, duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
      className="group relative overflow-hidden rounded-[24px] border border-slate-200/80 bg-white shadow-[0_8px_30px_rgba(15,23,42,0.06)] transition-shadow hover:shadow-[0_16px_40px_rgba(15,23,42,0.09)]"
    >
      <div className={cn("h-1.5 w-full bg-gradient-to-r", meta.stripe)} />
      <div className={cn("absolute -right-10 -top-6 h-28 w-28 rounded-full blur-3xl opacity-0 transition-opacity group-hover:opacity-100", meta.glow)} />

      <div className="relative p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-3.5">
            <div
              className={cn(
                "flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white shadow-md ring-1",
                meta.ring,
              )}
            >
              <Icon className={cn("h-5 w-5", meta.iconColor)} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[10px] font-bold text-white">
                  Q{index + 1}
                </span>
                <span className={cn("rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide", meta.chip)}>
                  {qaTypeLabel(type)}
                </span>
                {q.difficulty ? (
                  <span className={cn("rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase", difficultyStyle)}>
                    {q.difficulty}
                  </span>
                ) : null}
              </div>
              {q.question &&
              ["short_answer", "long_answer", "explain", "true_false", "fill_blank", "match_following", "sequence"].includes(
                type,
              ) ? (
                <p className="mt-3 text-base font-semibold leading-relaxed text-slate-900">{q.question}</p>
              ) : type === "mcq" && q.question ? (
                <p className="mt-3 text-base font-semibold leading-relaxed text-slate-900">{q.question}</p>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500 transition hover:bg-slate-100"
            aria-label={open ? "Collapse" : "Expand"}
          >
            <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
          </button>
        </div>

        <AnimatePresence initial={false}>
          {open ? (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="overflow-hidden"
            >
              <QuestionBody q={q} showAnswers={showAnswers} />

              {showAnswers && type === "match_following" && q.correctAnswer ? (
                <AnswerPanel label="Answer key">{formatCorrectAnswer(q.correctAnswer)}</AnswerPanel>
              ) : null}

              {needsAnswerPanel ? (
                <AnswerPanel label="Model answer">{formatCorrectAnswer(q.correctAnswer)}</AnswerPanel>
              ) : null}

              {showAnswers && type === "assertion_reason" && q.correctAnswer ? (
                <AnswerPanel label="Correct A–R relationship">{formatCorrectAnswer(q.correctAnswer)}</AnswerPanel>
              ) : null}

              {showAnswers && Array.isArray(q.rubricPoints) && q.rubricPoints.length > 0 ? (
                <RubricPanel points={q.rubricPoints} />
              ) : null}

              {showAnswers && q.explanation ? (
                <AnswerPanel label="Explanation" variant="explain">
                  {q.explanation}
                </AnswerPanel>
              ) : null}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </motion.article>
  );
}

type PracticePreviewProps = {
  content: SmartQaContent;
  meta?: {
    classNumber?: string;
    subject?: string;
    topic?: string;
    subtopic?: string;
  };
};

export function PracticePreview({ content, meta }: PracticePreviewProps) {
  const [showAnswers, setShowAnswers] = useState(true);
  const [filterType, setFilterType] = useState<string>("all");
  const questions = content.questions || [];

  const stats = useMemo(() => {
    const byType: Record<string, number> = {};
    const byDiff: Record<string, number> = { easy: 0, medium: 0, hard: 0 };
    for (const q of questions) {
      const t = normalizeQaType(q.type) || "other";
      byType[t] = (byType[t] || 0) + 1;
      if (q.difficulty && q.difficulty in byDiff) byDiff[q.difficulty] += 1;
    }
    return { byType, byDiff, total: questions.length };
  }, [questions]);

  const filtered =
    filterType === "all"
      ? questions
      : questions.filter((q) => normalizeQaType(q.type) === filterType);

  const usedTypes = Object.keys(stats.byType);

  return (
    <div className="space-y-6">
      {/* Hero */}
      <div className="relative overflow-hidden rounded-[28px] border border-orange-200/60 bg-gradient-to-br from-orange-600 via-amber-500 to-yellow-500 p-6 text-white shadow-[0_20px_60px_rgba(234,88,12,0.32)] sm:p-8">
        <div className="pointer-events-none absolute -right-8 -top-8 opacity-25">
          <TargetIllustration className="h-44 w-44" />
        </div>
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_15%_85%,rgba(255,255,255,0.14),transparent_50%)]" />

        <div className="relative">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] backdrop-blur-sm">
            <ClipboardList className="h-3.5 w-3.5" />
            Smart Q&A Practice
          </span>

          <h2 className="mt-4 max-w-2xl text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl lg:text-4xl">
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

          {/* Stats strip */}
          <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: "Questions", value: stats.total },
              { label: "Easy", value: stats.byDiff.easy },
              { label: "Medium", value: stats.byDiff.medium },
              { label: "Hard", value: stats.byDiff.hard },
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

      {/* Toolbar */}
      <div className="flex flex-col gap-3 rounded-[20px] border border-slate-200/80 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setFilterType("all")}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-bold transition",
              filterType === "all"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200",
            )}
          >
            All ({stats.total})
          </button>
          {usedTypes.map((t) => {
            const m = metaFor(t);
            const Icon = m.icon;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setFilterType(t)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition",
                  filterType === t ? "bg-slate-900 text-white" : cn(m.chip, "hover:opacity-90"),
                )}
              >
                <Icon className="h-3 w-3" />
                {qaTypeLabel(t)} ({stats.byType[t]})
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setShowAnswers((v) => !v)}
          className={cn(
            "inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition",
            showAnswers
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-slate-200 bg-slate-50 text-slate-700",
          )}
        >
          {showAnswers ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          {showAnswers ? "Answer key visible" : "Hide answers"}
        </button>
      </div>

      {/* Questions */}
      <div className="space-y-4">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-6 py-12 text-center text-sm text-slate-500">
            No questions match this filter.
          </div>
        ) : (
          filtered.map((q, i) => {
            const globalIndex = questions.indexOf(q);
            return (
              <QuestionCard
                key={q.id || i}
                q={q}
                index={globalIndex >= 0 ? globalIndex : i}
                showAnswers={showAnswers}
              />
            );
          })
        )}
      </div>

      {/* Type legend */}
      {usedTypes.length > 1 ? (
        <div className="rounded-[20px] border border-slate-200/80 bg-gradient-to-br from-slate-50 to-white p-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Question formats in this set</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {QA_QUESTION_TYPES.filter((t) => stats.byType[t]).map((t) => {
              const m = metaFor(t);
              const Icon = m.icon;
              return (
                <span
                  key={t}
                  className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold", m.chip)}
                >
                  <Icon className="h-3 w-3" />
                  {qaTypeLabel(t)}
                </span>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
