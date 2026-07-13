import { AlertTriangle } from "lucide-react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import type { AiGenerationRecord } from "@/lib/ai-content-studio-api";
import { GroundingBadge } from "../GroundingBadge";

type Section = {
  id?: string;
  heading?: string;
  body?: string;
};

type Question = {
  id?: string;
  type?: "mcq" | "short_answer" | "explain_own_words" | string;
  question?: string;
  options?: string[];
  correctAnswer?: string;
  explanation?: string;
  difficulty?: "easy" | "medium" | "hard" | string;
};

type Content = {
  title?: string;
  sections?: Section[];
  questions?: Question[];
  points?: Array<{ id?: string; text?: string; whyItMatters?: string }>;
};

const TOOL_THEMES: Record<string, { gradient: string; accent: string; badge: string }> = {
  "concept-breakdown-explainer": { gradient: "from-violet-500/10 via-purple-50 to-fuchsia-50", accent: "text-violet-700", badge: "bg-violet-100 text-violet-800" },
  "chapter-summary-creator": { gradient: "from-slate-500/10 via-gray-50 to-zinc-50", accent: "text-slate-800", badge: "bg-slate-100 text-slate-800" },
  "smart-qa-practice-generator": { gradient: "from-orange-500/10 via-amber-50 to-yellow-50", accent: "text-orange-800", badge: "bg-orange-100 text-orange-800" },
  "key-points-extractor": { gradient: "from-teal-500/10 via-emerald-50 to-cyan-50", accent: "text-teal-800", badge: "bg-teal-100 text-teal-800" },
};

const TYPE_LABELS: Record<string, string> = {
  mcq: "MCQ",
  short_answer: "Short answer",
  explain_own_words: "Explain in your own words",
};

function ValidationFailureBanner({ issues }: { issues?: string[] }) {
  return (
    <div className="mb-6 rounded-[20px] border border-amber-200 bg-amber-50 p-5 text-amber-950">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        <div>
          <p className="font-bold">Generation didn&apos;t match the expected format — try regenerating</p>
          <p className="mt-1 text-sm text-amber-900/80">
            The model output could not be validated after multiple attempts.
          </p>
          {issues && issues.length > 0 && (
            <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-amber-900/70">
              {issues.slice(0, 6).map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function ConceptBreakdownPreview({ content, theme }: { content: Content; theme: typeof TOOL_THEMES[string] }) {
  return (
    <div className="space-y-6">
      {content.sections?.map((s, i) => (
        <motion.div
          key={s.id || i}
          initial={{ opacity: 0, x: -12 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: i * 0.06 }}
          className="relative pl-8"
        >
          <div className={cn("absolute left-0 top-2 h-4 w-4 rounded-full border-4 border-white shadow", theme.badge)} />
          {i < (content.sections?.length || 0) - 1 && (
            <div className="absolute left-[7px] top-6 h-full w-0.5 bg-gradient-to-b from-violet-300 to-transparent" />
          )}
          <div className="rounded-[20px] border border-violet-100 bg-white p-5 shadow-sm">
            <h3 className={cn("text-lg font-bold", theme.accent)}>{s.heading || s.id}</h3>
            {s.body && <p className="mt-2 text-sm leading-relaxed text-slate-700">{s.body}</p>}
          </div>
        </motion.div>
      ))}
    </div>
  );
}

function ChapterSummaryPreview({ content }: { content: Content }) {
  return (
    <div className="space-y-4">
      {content.sections?.map((s, i) => (
        <motion.div
          key={s.id || i}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.05 }}
          className="rounded-[20px] border border-slate-200 bg-white p-5 shadow-sm"
        >
          <h3 className="font-bold text-slate-900">{s.heading || s.id}</h3>
          {s.body && <p className="mt-2 text-sm leading-relaxed text-slate-700">{s.body}</p>}
        </motion.div>
      ))}
    </div>
  );
}

function PracticePreview({ content }: { content: Content }) {
  const colors = ["border-l-orange-400", "border-l-amber-400", "border-l-rose-400", "border-l-teal-400"];
  return (
    <div className="space-y-4">
      {content.questions?.map((q, i) => (
        <motion.div
          key={q.id || i}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.05 }}
          className={cn("rounded-[20px] border border-slate-200 border-l-4 bg-white p-5 shadow-sm", colors[i % colors.length])}
        >
          <div className="flex flex-wrap gap-2">
            {q.type && (
              <Badge variant="secondary" className="text-xs font-semibold uppercase">
                {TYPE_LABELS[q.type] || q.type}
              </Badge>
            )}
            {q.difficulty && (
              <Badge variant="outline" className="text-xs font-semibold uppercase">
                {q.difficulty}
              </Badge>
            )}
          </div>
          <p className="mt-3 text-base font-semibold text-slate-900">{q.question}</p>
          {q.type === "mcq" && Array.isArray(q.options) && q.options.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {q.options.map((opt) => (
                <li
                  key={opt}
                  className={cn(
                    "rounded-lg px-3 py-2 text-sm",
                    opt === q.correctAnswer ? "bg-emerald-50 font-medium text-emerald-900" : "bg-slate-50 text-slate-700",
                  )}
                >
                  {opt}
                </li>
              ))}
            </ul>
          )}
          {q.correctAnswer && q.type !== "mcq" && (
            <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
              <span className="font-semibold">Correct answer:</span> {q.correctAnswer}
            </p>
          )}
          {q.explanation && (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <span className="font-semibold">Explanation:</span> {q.explanation}
            </p>
          )}
        </motion.div>
      ))}
    </div>
  );
}

function KeyPointsExtractorPreview({ content }: { content: Content }) {
  return (
    <div className="space-y-3">
      {content.points?.map((p, i) => (
        <motion.div
          key={p.id || i}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.05 }}
          className="rounded-[20px] border border-teal-100 bg-white p-5 shadow-sm"
        >
          <p className="text-sm font-semibold leading-relaxed text-slate-900">{p.text}</p>
          {p.whyItMatters && (
            <p className="mt-2 text-xs text-slate-500">{p.whyItMatters}</p>
          )}
        </motion.div>
      ))}
    </div>
  );
}

function renderToolPreview(tool: string, content: Content, theme: typeof TOOL_THEMES[string]) {
  switch (tool) {
    case "concept-breakdown-explainer":
      return <ConceptBreakdownPreview content={content} theme={theme} />;
    case "chapter-summary-creator":
      return <ChapterSummaryPreview content={content} />;
    case "smart-qa-practice-generator":
      return <PracticePreview content={content} />;
    case "key-points-extractor":
      return <KeyPointsExtractorPreview content={content} />;
    default:
      if (content.points?.length) return <KeyPointsExtractorPreview content={content} />;
      if (content.questions?.length) return <PracticePreview content={content} />;
      return <ChapterSummaryPreview content={content} />;
  }
}

export function ToolPreview({ record }: { record: AiGenerationRecord }) {
  const content = (record.structuredContent || {}) as Content;
  const theme = TOOL_THEMES[record.tool] || TOOL_THEMES["concept-breakdown-explainer"];
  const isValid = record.validation?.valid !== false;

  return (
    <div
      id={`ai-preview-${record._id}`}
      className={cn("rounded-[24px] bg-gradient-to-br p-6 sm:p-8", theme.gradient)}
    >
      <header className="mb-8 text-center">
        <span className={cn("inline-block rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider", theme.badge)}>
          {record.toolName || record.tool}
        </span>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
          {content.title || record.title}
        </h1>
        <p className="mt-2 text-base text-slate-600">
          Class {record.classNumber} · {record.subject} · {record.topic}
          {record.subtopic ? ` · ${record.subtopic}` : ""}
        </p>
        <GroundingBadge
          className="mt-3 justify-center"
          bookTextUsed={record.bookTextUsed}
          ragChunkCount={record.ragChunkCount}
        />
      </header>

      {!isValid ? (
        <ValidationFailureBanner issues={record.validation?.issues} />
      ) : (
        renderToolPreview(record.tool, content, theme)
      )}
    </div>
  );
}
