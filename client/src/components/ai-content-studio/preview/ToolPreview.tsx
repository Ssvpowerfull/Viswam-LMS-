import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import type { AiGenerationRecord } from "@/lib/ai-content-studio-api";

type Section = {
  id?: string;
  type?: string;
  title?: string;
  body?: string;
  question?: string;
  hint?: string;
  answer?: string;
  front?: string;
  back?: string;
  memoryTrick?: string;
  difficulty?: string;
  xp?: number;
  year?: string;
  description?: string;
  illustration?: string;
  label?: string;
  items?: Array<string | { text?: string }>;
  tips?: string[];
  color?: string;
  children?: Section[];
};

type Content = {
  title?: string;
  subtitle?: string;
  hero?: { headline?: string; subheadline?: string; illustration?: string };
  sections?: Section[];
  metadata?: { readingMinutes?: number; difficulty?: string };
};

const TOOL_THEMES: Record<string, { gradient: string; accent: string; badge: string }> = {
  concept_breakdown: { gradient: "from-violet-500/10 via-purple-50 to-fuchsia-50", accent: "text-violet-700", badge: "bg-violet-100 text-violet-800" },
  smart_study_guide: { gradient: "from-sky-500/10 via-blue-50 to-indigo-50", accent: "text-sky-800", badge: "bg-sky-100 text-sky-800" },
  practice_qa: { gradient: "from-orange-500/10 via-amber-50 to-yellow-50", accent: "text-orange-800", badge: "bg-orange-100 text-orange-800" },
  chapter_summary: { gradient: "from-slate-500/10 via-gray-50 to-zinc-50", accent: "text-slate-800", badge: "bg-slate-100 text-slate-800" },
  key_points: { gradient: "from-teal-500/10 via-emerald-50 to-cyan-50", accent: "text-teal-800", badge: "bg-teal-100 text-teal-800" },
  mind_map: { gradient: "from-pink-500/10 via-rose-50 to-purple-50", accent: "text-pink-800", badge: "bg-pink-100 text-pink-800" },
  flashcards: { gradient: "from-indigo-500/10 via-violet-50 to-blue-50", accent: "text-indigo-800", badge: "bg-indigo-100 text-indigo-800" },
  timeline: { gradient: "from-amber-500/10 via-yellow-50 to-orange-50", accent: "text-amber-900", badge: "bg-amber-100 text-amber-900" },
  case_study: { gradient: "from-green-500/10 via-lime-50 to-emerald-50", accent: "text-green-800", badge: "bg-green-100 text-green-800" },
};

function itemText(item: string | { text?: string }) {
  return typeof item === "string" ? item : item?.text || "";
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
            <h3 className={cn("text-lg font-bold", theme.accent)}>{s.title}</h3>
            {s.body && <p className="mt-2 text-sm leading-relaxed text-slate-700">{s.body}</p>}
            {s.items?.length ? (
              <ul className="mt-3 space-y-2">
                {s.items.map((it, j) => (
                  <li key={j} className="rounded-xl bg-violet-50 px-3 py-2 text-sm text-violet-900">
                    {itemText(it)}
                  </li>
                ))}
              </ul>
            ) : null}
            {s.tips?.length ? (
              <div className="mt-3 rounded-xl border border-dashed border-violet-200 bg-violet-50/50 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-violet-600">Memory trick</p>
                {s.tips.map((t, j) => (
                  <p key={j} className="mt-1 text-sm text-violet-800">{t}</p>
                ))}
              </div>
            ) : null}
          </div>
        </motion.div>
      ))}
    </div>
  );
}

function StudyGuidePreview({ content, theme }: { content: Content; theme: typeof TOOL_THEMES[string] }) {
  return (
    <div className="space-y-5">
      <div className="grid gap-4 md:grid-cols-2">
        {content.sections?.map((s, i) => (
          <motion.article
            key={s.id || i}
            whileHover={{ y: -4 }}
            className={cn(
              "overflow-hidden rounded-[24px] border bg-white shadow-md",
              i === 0 ? "md:col-span-2" : "",
            )}
          >
            <div className={cn("h-2 bg-gradient-to-r", i % 2 ? "from-sky-400 to-blue-500" : "from-indigo-400 to-violet-500")} />
            <div className="p-5">
              <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", theme.badge)}>
                Objective {i + 1}
              </span>
              <h3 className="mt-2 text-lg font-bold text-slate-900">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{s.body}</p>
            </div>
          </motion.article>
        ))}
      </div>
    </div>
  );
}

function PracticePreview({ content }: { content: Content }) {
  const colors = ["border-l-orange-400", "border-l-amber-400", "border-l-rose-400", "border-l-teal-400"];
  return (
    <div className="space-y-4">
      {content.sections?.map((s, i) => (
        <motion.div
          key={s.id || i}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.05 }}
          className={cn("rounded-[20px] border border-slate-200 border-l-4 bg-white p-5 shadow-sm", colors[i % colors.length])}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-bold uppercase text-orange-800">
              {s.difficulty || "medium"}
            </span>
            {s.xp != null && <span className="text-xs font-semibold text-amber-600">+{s.xp} XP</span>}
          </div>
          <p className="mt-3 text-base font-semibold text-slate-900">{s.question || s.title}</p>
          {s.hint && (
            <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <span className="font-semibold">Hint:</span> {s.hint}
            </p>
          )}
          {s.answer && (
            <details className="mt-3 group">
              <summary className="cursor-pointer text-sm font-semibold text-orange-700">Reveal answer</summary>
              <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{s.answer}</p>
            </details>
          )}
        </motion.div>
      ))}
    </div>
  );
}

function FlashcardsPreview({ content }: { content: Content }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {content.sections?.map((s, i) => (
        <motion.div
          key={s.id || i}
          whileHover={{ rotateY: 6, scale: 1.02 }}
          className="min-h-[140px] rounded-[20px] border border-indigo-100 bg-gradient-to-br from-indigo-50 to-violet-100 p-4 shadow"
        >
          <p className="text-xs font-semibold uppercase text-indigo-500">Card {i + 1}</p>
          <p className="mt-2 font-bold text-indigo-950">{s.front || s.title}</p>
          <p className="mt-3 border-t border-indigo-200 pt-3 text-sm text-indigo-900">{s.back || s.body}</p>
          {s.memoryTrick && <p className="mt-2 text-xs italic text-violet-700">💡 {s.memoryTrick}</p>}
        </motion.div>
      ))}
    </div>
  );
}

function TimelinePreview({ content }: { content: Content }) {
  return (
    <div className="space-y-0">
      {content.sections?.map((s, i) => (
        <motion.div key={s.id || i} className="flex gap-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.07 }}>
          <div className="flex flex-col items-center">
            <div className="rounded-full bg-amber-500 px-3 py-1 text-xs font-bold text-white">{s.year || i + 1}</div>
            {i < (content.sections?.length || 0) - 1 && <div className="my-1 w-0.5 flex-1 bg-amber-200" />}
          </div>
          <div className="mb-6 flex-1 rounded-[20px] border border-amber-100 bg-white p-4 shadow-sm">
            <h3 className="font-bold text-amber-950">{s.title}</h3>
            <p className="mt-1 text-sm text-slate-700">{s.description || s.body}</p>
          </div>
        </motion.div>
      ))}
    </div>
  );
}

function MindMapPreview({ content }: { content: Content }) {
  return (
    <div className="flex flex-col items-center gap-6 py-4">
      <div className="rounded-full bg-gradient-to-br from-pink-500 to-violet-600 px-8 py-4 text-center text-lg font-bold text-white shadow-lg">
        {content.title}
      </div>
      <div className="grid w-full max-w-3xl gap-4 sm:grid-cols-2">
        {content.sections?.map((s, i) => (
          <motion.div
            key={s.id || i}
            whileHover={{ scale: 1.03 }}
            className="rounded-[20px] border-2 border-pink-200 bg-pink-50 p-4 text-center"
          >
            <p className="font-bold text-pink-900">{s.label || s.title}</p>
            {s.body && <p className="mt-1 text-sm text-pink-800">{s.body}</p>}
          </motion.div>
        ))}
      </div>
    </div>
  );
}

function DefaultNotesPreview({ content, sticky }: { content: Content; sticky?: boolean }) {
  return (
    <div className="space-y-4">
      {content.sections?.map((s, i) => (
        <motion.div
          key={s.id || i}
          className={cn(
            "rounded-[20px] p-5 shadow-sm",
            sticky
              ? "rotate-[-0.5deg] border border-yellow-200 bg-yellow-50"
              : "border border-slate-200 bg-white",
          )}
          style={sticky ? { transform: `rotate(${(i % 2 ? 1 : -1) * 0.6}deg)` } : undefined}
        >
          <h3 className="font-bold text-slate-900">{s.title || s.label}</h3>
          <p className="mt-2 text-sm leading-relaxed text-slate-700">{s.body}</p>
          {s.items?.length ? (
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-700">
              {s.items.map((it, j) => (
                <li key={j}>{itemText(it)}</li>
              ))}
            </ul>
          ) : null}
        </motion.div>
      ))}
    </div>
  );
}

export function ToolPreview({ record }: { record: AiGenerationRecord }) {
  const content = (record.structuredContent || {}) as Content;
  const theme = TOOL_THEMES[record.tool] || TOOL_THEMES.concept_breakdown;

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
        {(content.subtitle || record.topic) && (
          <p className="mt-2 text-base text-slate-600">{content.subtitle || `${record.subject} · ${record.topic}`}</p>
        )}
        {content.hero?.headline && (
          <p className="mt-4 text-lg font-medium text-slate-700">{content.hero.headline}</p>
        )}
      </header>

      {record.tool === "concept_breakdown" && <ConceptBreakdownPreview content={content} theme={theme} />}
      {record.tool === "smart_study_guide" && <StudyGuidePreview content={content} theme={theme} />}
      {record.tool === "practice_qa" && <PracticePreview content={content} />}
      {record.tool === "flashcards" && <FlashcardsPreview content={content} />}
      {record.tool === "timeline" && <TimelinePreview content={content} />}
      {record.tool === "mind_map" && <MindMapPreview content={content} />}
      {record.tool === "key_points" && <DefaultNotesPreview content={content} sticky />}
      {record.tool === "chapter_summary" && <DefaultNotesPreview content={content} />}
      {record.tool === "case_study" && <DefaultNotesPreview content={content} />}
      {!["concept_breakdown", "smart_study_guide", "practice_qa", "flashcards", "timeline", "mind_map", "key_points", "chapter_summary", "case_study"].includes(record.tool) && (
        <DefaultNotesPreview content={content} />
      )}
    </div>
  );
}
