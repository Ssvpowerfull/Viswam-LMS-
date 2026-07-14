import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle,
  BookMarked,
  BookOpen,
  Calculator,
  CheckCircle2,
  ClipboardList,
  Globe2,
  GraduationCap,
  Lightbulb,
  ListChecks,
  Sparkles,
  Zap,
} from "lucide-react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { BooksIllustration } from "../illustrations";

type Section = {
  id?: string;
  heading?: string;
  body?: string;
};

type Content = {
  title?: string;
  sections?: Section[];
};

type SectionMeta = {
  icon: LucideIcon;
  step: number;
  gradient: string;
  glow: string;
  ring: string;
  iconColor: string;
  chip: string;
  variant: "default" | "terms" | "formulas" | "example" | "warning" | "tips" | "revision" | "recap";
};

const SECTION_META: Record<string, SectionMeta> = {
  chapter_overview: {
    icon: BookOpen,
    step: 1,
    gradient: "from-slate-600 via-slate-700 to-zinc-700",
    glow: "bg-slate-400/20",
    ring: "ring-slate-200/80",
    iconColor: "text-slate-700",
    chip: "bg-slate-100 text-slate-800",
    variant: "default",
  },
  key_concepts: {
    icon: Lightbulb,
    step: 2,
    gradient: "from-violet-600 via-purple-600 to-fuchsia-600",
    glow: "bg-violet-400/20",
    ring: "ring-violet-200/80",
    iconColor: "text-violet-600",
    chip: "bg-violet-100 text-violet-800",
    variant: "default",
  },
  important_terms: {
    icon: BookMarked,
    step: 3,
    gradient: "from-indigo-600 via-blue-600 to-sky-600",
    glow: "bg-indigo-400/20",
    ring: "ring-indigo-200/80",
    iconColor: "text-indigo-600",
    chip: "bg-indigo-100 text-indigo-800",
    variant: "terms",
  },
  formulas_rules: {
    icon: Calculator,
    step: 4,
    gradient: "from-teal-600 via-cyan-600 to-sky-600",
    glow: "bg-teal-400/20",
    ring: "ring-teal-200/80",
    iconColor: "text-teal-600",
    chip: "bg-teal-100 text-teal-800",
    variant: "formulas",
  },
  worked_examples: {
    icon: ClipboardList,
    step: 5,
    gradient: "from-emerald-600 via-green-600 to-lime-600",
    glow: "bg-emerald-400/20",
    ring: "ring-emerald-200/80",
    iconColor: "text-emerald-600",
    chip: "bg-emerald-100 text-emerald-800",
    variant: "example",
  },
  real_life_applications: {
    icon: Globe2,
    step: 6,
    gradient: "from-amber-500 via-orange-500 to-rose-500",
    glow: "bg-amber-400/20",
    ring: "ring-amber-200/80",
    iconColor: "text-amber-600",
    chip: "bg-amber-100 text-amber-900",
    variant: "default",
  },
  common_mistakes: {
    icon: AlertTriangle,
    step: 7,
    gradient: "from-rose-600 via-red-600 to-orange-600",
    glow: "bg-rose-400/20",
    ring: "ring-rose-200/80",
    iconColor: "text-rose-600",
    chip: "bg-rose-100 text-rose-800",
    variant: "warning",
  },
  exam_tips: {
    icon: GraduationCap,
    step: 8,
    gradient: "from-fuchsia-600 via-pink-600 to-rose-500",
    glow: "bg-fuchsia-400/20",
    ring: "ring-fuchsia-200/80",
    iconColor: "text-fuchsia-600",
    chip: "bg-fuchsia-100 text-fuchsia-800",
    variant: "tips",
  },
  quick_revision: {
    icon: ListChecks,
    step: 9,
    gradient: "from-blue-600 via-indigo-600 to-violet-600",
    glow: "bg-blue-400/20",
    ring: "ring-blue-200/80",
    iconColor: "text-blue-600",
    chip: "bg-blue-100 text-blue-800",
    variant: "revision",
  },
  chapter_recap: {
    icon: CheckCircle2,
    step: 10,
    gradient: "from-slate-700 via-zinc-800 to-slate-900",
    glow: "bg-slate-400/25",
    ring: "ring-slate-300/80",
    iconColor: "text-slate-800",
    chip: "bg-slate-200 text-slate-900",
    variant: "recap",
  },
};

/** Map legacy 6-section ids to current meta keys. */
const LEGACY_SECTION_IDS: Record<string, string> = {
  overview: "chapter_overview",
  formulas_definitions: "formulas_rules",
  examples: "worked_examples",
  connections: "real_life_applications",
  recap: "chapter_recap",
};

const FALLBACK_META: SectionMeta = {
  icon: Zap,
  step: 0,
  gradient: "from-slate-600 to-slate-700",
  glow: "bg-slate-400/15",
  ring: "ring-slate-200/80",
  iconColor: "text-slate-600",
  chip: "bg-slate-100 text-slate-800",
  variant: "default",
};

function metaForSection(section: Section, index: number): SectionMeta {
  const rawId = section.id || "";
  const mappedId = LEGACY_SECTION_IDS[rawId] || rawId;
  const base = SECTION_META[mappedId] || FALLBACK_META;
  return { ...base, step: base.step || index + 1 };
}

function parseBodyLines(body: string) {
  return body
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function isBulletLine(line: string) {
  return /^[-•*–—]\s+/.test(line);
}

function stripBullet(line: string) {
  return line.replace(/^[-•*–—]\s+/, "").replace(/^\d+[.)]\s+/, "");
}

function SectionBody({ body, variant }: { body: string; variant: SectionMeta["variant"] }) {
  const lines = parseBodyLines(body);
  const hasBullets = lines.some(isBulletLine);

  if (variant === "recap") {
    return (
      <p className="text-base font-medium leading-[1.8] text-slate-900 sm:text-lg">{body}</p>
    );
  }

  if (variant === "formulas") {
    return (
      <div className="rounded-2xl border border-teal-200/80 bg-gradient-to-br from-teal-50/90 to-white p-5 font-mono text-sm leading-relaxed text-teal-950">
        {lines.map((line, i) => (
          <p key={i} className={i > 0 ? "mt-2" : ""}>
            {line}
          </p>
        ))}
      </div>
    );
  }

  if (variant === "example") {
    return (
      <div className="rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/90 to-white p-5 text-sm leading-relaxed text-emerald-950">
        {lines.map((line, i) => (
          <p key={i} className={i > 0 ? "mt-3" : ""}>
            {line}
          </p>
        ))}
      </div>
    );
  }

  if (variant === "terms") {
    return (
      <dl className="space-y-3">
        {lines.map((line, i) => {
          const [term, ...rest] = line.split(/[:–—-]/);
          const def = rest.join(":").trim();
          return (
            <div key={i} className="rounded-xl border border-indigo-100 bg-indigo-50/50 px-4 py-3">
              {def ? (
                <>
                  <dt className="text-sm font-bold text-indigo-900">{stripBullet(term)}</dt>
                  <dd className="mt-1 text-sm text-indigo-950/90">{def}</dd>
                </>
              ) : (
                <dd className="text-sm text-indigo-950">{stripBullet(line)}</dd>
              )}
            </div>
          );
        })}
      </dl>
    );
  }

  if (variant === "warning") {
    return (
      <ul className="space-y-2.5">
        {lines.map((line, i) => (
          <li
            key={i}
            className="flex gap-3 rounded-xl border border-rose-100 bg-rose-50/80 px-4 py-3 text-sm text-rose-950"
          >
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rose-200 text-[10px] font-bold text-rose-800">
              ✕
            </span>
            <span>{stripBullet(line)}</span>
          </li>
        ))}
      </ul>
    );
  }

  if (variant === "tips" || variant === "revision") {
    return (
      <div className="grid gap-2 sm:grid-cols-2">
        {lines.map((line, i) => (
          <div
            key={i}
            className={cn(
              "flex gap-2 rounded-xl border px-3 py-2.5 text-sm leading-relaxed",
              variant === "tips"
                ? "border-fuchsia-100 bg-fuchsia-50/70 text-fuchsia-950"
                : "border-blue-100 bg-blue-50/70 text-blue-950",
            )}
          >
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 opacity-70" />
            <span>{stripBullet(line)}</span>
          </div>
        ))}
      </div>
    );
  }

  if (hasBullets) {
    return (
      <ul className="space-y-2">
        {lines.map((line, i) => (
          <li key={i} className="flex gap-2 text-sm leading-relaxed text-slate-700">
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />
            <span>{stripBullet(line)}</span>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="space-y-3">
      {lines.map((line, i) => (
        <p key={i} className="text-sm leading-[1.8] text-slate-700 sm:text-[15px]">
          {line}
        </p>
      ))}
    </div>
  );
}

function SectionCard({ section, index }: { section: Section; index: number }) {
  const meta = metaForSection(section, index);
  const Icon = meta.icon;
  const heading = section.heading || section.id?.replace(/_/g, " ") || `Section ${index + 1}`;
  const isRecap = meta.variant === "recap";

  return (
    <motion.article
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.04, duration: 0.35 }}
      className={cn(
        "relative overflow-hidden rounded-[24px] border bg-white shadow-[0_8px_30px_rgba(15,23,42,0.06)]",
        isRecap ? "border-slate-300/80" : "border-slate-200/80",
      )}
    >
      <div className={cn("h-1.5 w-full bg-gradient-to-r", meta.gradient, isRecap && "h-2")} />
      <div className={cn("relative p-5 sm:p-6", isRecap && "bg-gradient-to-br from-slate-50/80 via-white to-zinc-50/40")}>
        <div className="flex items-start gap-4">
          <div className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white shadow-md ring-1", meta.ring)}>
            <Icon className={cn("h-5 w-5", meta.iconColor)} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className={cn("rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider", meta.chip)}>
                Section {meta.step}
              </span>
              {isRecap ? (
                <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                  Final recap
                </span>
              ) : null}
            </div>
            <h3 className="text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">{heading}</h3>
            {section.body ? (
              <div className="mt-4">
                <SectionBody body={section.body} variant={meta.variant} />
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </motion.article>
  );
}

type ChapterSummaryPreviewProps = {
  content: Content;
  meta?: {
    classNumber?: string;
    subject?: string;
    topic?: string;
    subtopic?: string;
  };
};

export function ChapterSummaryPreview({ content, meta }: ChapterSummaryPreviewProps) {
  const sections = content.sections || [];
  const total = 10;

  return (
    <div className="space-y-8">
      <div className="relative overflow-hidden rounded-[28px] border border-slate-300/50 bg-gradient-to-br from-slate-700 via-slate-800 to-zinc-900 p-6 text-white shadow-[0_20px_60px_rgba(15,23,42,0.35)] sm:p-8">
        <div className="pointer-events-none absolute -right-6 -top-6 opacity-20">
          <BooksIllustration className="h-40 w-40" />
        </div>
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_80%,rgba(255,255,255,0.1),transparent_50%)]" />

        <div className="relative">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] backdrop-blur-sm">
            <BookOpen className="h-3.5 w-3.5" />
            Chapter Summary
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
          <div className="mt-6">
            <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-white/70">
              <span>Chapter summary journey</span>
              <span>
                {sections.length} / {total} sections
              </span>
            </div>
            <div className="flex gap-1">
              {Array.from({ length: total }).map((_, i) => {
                const filled = i < sections.length;
                const sectionMeta = sections[i] ? metaForSection(sections[i], i) : null;
                return (
                  <div
                    key={i}
                    className={cn(
                      "h-1.5 flex-1 rounded-full",
                      filled
                        ? `bg-gradient-to-r ${sectionMeta?.gradient || "from-white to-white/80"}`
                        : "bg-white/20",
                    )}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-5">
        {sections.map((section, i) => (
          <SectionCard key={section.id || i} section={section} index={i} />
        ))}
      </div>
    </div>
  );
}
