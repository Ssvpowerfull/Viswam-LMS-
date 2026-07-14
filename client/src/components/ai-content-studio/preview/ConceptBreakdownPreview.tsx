import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle,
  BookOpen,
  Calculator,
  CheckCircle2,
  Globe2,
  Lightbulb,
  ListOrdered,
  Sparkles,
  Target,
  Zap,
} from "lucide-react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { BrainIllustration } from "../illustrations";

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
  variant: "default" | "example" | "warning" | "tips" | "summary" | "steps";
};

const SECTION_META: Record<string, SectionMeta> = {
  what_is_this_concept: {
    icon: Lightbulb,
    step: 1,
    gradient: "from-violet-600 via-purple-600 to-fuchsia-600",
    glow: "bg-violet-400/20",
    ring: "ring-violet-200/80",
    iconColor: "text-violet-600",
    chip: "bg-violet-100 text-violet-800",
    variant: "default",
  },
  why_do_we_learn_this: {
    icon: Target,
    step: 2,
    gradient: "from-indigo-600 via-blue-600 to-sky-600",
    glow: "bg-indigo-400/20",
    ring: "ring-indigo-200/80",
    iconColor: "text-indigo-600",
    chip: "bg-indigo-100 text-indigo-800",
    variant: "default",
  },
  before_you_begin: {
    icon: BookOpen,
    step: 3,
    gradient: "from-blue-600 via-cyan-600 to-teal-600",
    glow: "bg-blue-400/20",
    ring: "ring-blue-200/80",
    iconColor: "text-blue-600",
    chip: "bg-blue-100 text-blue-800",
    variant: "default",
  },
  how_to_solve: {
    icon: ListOrdered,
    step: 4,
    gradient: "from-teal-600 via-emerald-600 to-green-600",
    glow: "bg-teal-400/20",
    ring: "ring-teal-200/80",
    iconColor: "text-teal-600",
    chip: "bg-teal-100 text-teal-800",
    variant: "steps",
  },
  worked_example: {
    icon: Calculator,
    step: 5,
    gradient: "from-emerald-600 via-green-600 to-lime-600",
    glow: "bg-emerald-400/20",
    ring: "ring-emerald-200/80",
    iconColor: "text-emerald-600",
    chip: "bg-emerald-100 text-emerald-800",
    variant: "example",
  },
  real_life_connection: {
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
  quick_tips: {
    icon: Sparkles,
    step: 8,
    gradient: "from-fuchsia-600 via-pink-600 to-rose-500",
    glow: "bg-fuchsia-400/20",
    ring: "ring-fuchsia-200/80",
    iconColor: "text-fuchsia-600",
    chip: "bg-fuchsia-100 text-fuchsia-800",
    variant: "tips",
  },
  summary: {
    icon: CheckCircle2,
    step: 9,
    gradient: "from-violet-700 via-purple-700 to-indigo-700",
    glow: "bg-violet-400/25",
    ring: "ring-violet-300/80",
    iconColor: "text-violet-700",
    chip: "bg-violet-100 text-violet-900",
    variant: "summary",
  },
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
  const base = (section.id && SECTION_META[section.id]) || FALLBACK_META;
  return { ...base, step: base.step || index + 1 };
}

function parseBodyLines(body: string) {
  return body
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function isBulletLine(line: string) {
  return /^[-•*–—]\s+/.test(line) || /^[•]\s*/.test(line);
}

function isNumberedLine(line: string) {
  return /^\d+[.)]\s+/.test(line);
}

function stripBullet(line: string) {
  return line.replace(/^[-•*–—]\s+/, "").replace(/^\d+[.)]\s+/, "");
}

function SectionBody({ body, variant }: { body: string; variant: SectionMeta["variant"] }) {
  const lines = parseBodyLines(body);
  const hasBullets = lines.some(isBulletLine);
  const hasNumbers = lines.some(isNumberedLine);

  if (variant === "summary") {
    return (
      <p className="text-base font-medium leading-[1.75] text-violet-950/90 sm:text-lg">
        {body}
      </p>
    );
  }

  if (variant === "example") {
    return (
      <div className="rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/90 to-white p-5 font-mono text-sm leading-relaxed text-emerald-950 shadow-inner sm:text-[15px]">
        {lines.map((line, i) => (
          <p key={i} className={i > 0 ? "mt-3" : ""}>
            {line}
          </p>
        ))}
      </div>
    );
  }

  if (variant === "warning") {
    return (
      <ul className="space-y-3">
        {lines.map((line, i) => (
          <li
            key={i}
            className="flex gap-3 rounded-xl border border-rose-100 bg-rose-50/80 px-4 py-3 text-sm leading-relaxed text-rose-950"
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

  if (variant === "tips") {
    return (
      <div className="grid gap-2.5 sm:grid-cols-2">
        {lines.map((line, i) => (
          <div
            key={i}
            className="flex gap-2.5 rounded-xl border border-fuchsia-100 bg-gradient-to-br from-fuchsia-50/90 to-white px-4 py-3 text-sm leading-relaxed text-fuchsia-950 shadow-sm"
          >
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-fuchsia-500" />
            <span>{stripBullet(line)}</span>
          </div>
        ))}
      </div>
    );
  }

  if (variant === "steps" || hasNumbers) {
    return (
      <ol className="space-y-3">
        {lines.map((line, i) => (
          <li key={i} className="flex gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-teal-500 to-emerald-600 text-xs font-bold text-white shadow-sm">
              {isNumberedLine(line) ? line.match(/^(\d+)/)?.[1] : i + 1}
            </span>
            <p className="pt-0.5 text-sm leading-relaxed text-slate-700 sm:text-[15px]">
              {stripBullet(line)}
            </p>
          </li>
        ))}
      </ol>
    );
  }

  if (hasBullets) {
    return (
      <ul className="space-y-2.5">
        {lines.map((line, i) => (
          <li key={i} className="flex gap-2.5 text-sm leading-relaxed text-slate-700 sm:text-[15px]">
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-violet-400" />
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
  const isSummary = meta.variant === "summary";

  return (
    <motion.article
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className={cn(
        "group relative overflow-hidden rounded-[24px] border bg-white shadow-[0_8px_30px_rgba(15,23,42,0.06)] transition-shadow hover:shadow-[0_16px_40px_rgba(15,23,42,0.09)]",
        isSummary ? "border-violet-200/80" : "border-slate-200/80",
      )}
    >
      <div className={cn("absolute -right-8 -top-8 h-32 w-32 rounded-full blur-3xl", meta.glow)} />

      <div
        className={cn(
          "h-1.5 w-full bg-gradient-to-r",
          meta.gradient,
          isSummary && "h-2",
        )}
      />

      <div className={cn("relative p-5 sm:p-6", isSummary && "bg-gradient-to-br from-violet-50/50 via-white to-purple-50/30")}>
        <div className="flex items-start gap-4">
          <div
            className={cn(
              "flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white shadow-md ring-1",
              meta.ring,
            )}
          >
            <Icon className={cn("h-5 w-5", meta.iconColor)} />
          </div>

          <div className="min-w-0 flex-1">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider",
                  meta.chip,
                )}
              >
                Step {meta.step}
              </span>
              {isSummary && (
                <span className="rounded-full bg-violet-600 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                  Revision
                </span>
              )}
            </div>

            <h3
              className={cn(
                "text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl",
                isSummary && "text-violet-950",
              )}
            >
              {heading}
            </h3>

            {section.body && (
              <div className="mt-4">
                <SectionBody body={section.body} variant={meta.variant} />
              </div>
            )}
          </div>
        </div>
      </div>
    </motion.article>
  );
}

type ConceptBreakdownPreviewProps = {
  content: Content;
  meta?: {
    classNumber?: string;
    subject?: string;
    topic?: string;
    subtopic?: string;
  };
};

export function ConceptBreakdownPreview({ content, meta }: ConceptBreakdownPreviewProps) {
  const sections = content.sections || [];
  const total = sections.length || 9;

  return (
    <div className="space-y-8">
      {/* Hero */}
      <div className="relative overflow-hidden rounded-[28px] border border-violet-200/60 bg-gradient-to-br from-violet-600 via-purple-600 to-indigo-700 p-6 text-white shadow-[0_20px_60px_rgba(91,33,182,0.35)] sm:p-8">
        <div className="pointer-events-none absolute -right-10 -top-10 opacity-30">
          <BrainIllustration className="h-40 w-40" />
        </div>
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_80%,rgba(255,255,255,0.12),transparent_50%)]" />

        <div className="relative">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] backdrop-blur-sm">
            <Sparkles className="h-3 w-3" />
            Concept Breakdown
          </span>

          <h2 className="mt-4 text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl lg:text-4xl">
            {content.title}
          </h2>

          {(meta?.classNumber || meta?.subject || meta?.topic) && (
            <div className="mt-4 flex flex-wrap gap-2">
              {meta.classNumber && (
                <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur-sm">
                  Class {meta.classNumber}
                </span>
              )}
              {meta.subject && (
                <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur-sm">
                  {meta.subject}
                </span>
              )}
              {meta.topic && (
                <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur-sm">
                  {meta.topic}
                </span>
              )}
              {meta.subtopic && (
                <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white/90 backdrop-blur-sm">
                  {meta.subtopic}
                </span>
              )}
            </div>
          )}

          {/* Journey progress */}
          <div className="mt-6">
            <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-white/70">
              <span>Learning journey</span>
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
                      "h-1.5 flex-1 rounded-full transition-all duration-300",
                      filled
                        ? `bg-gradient-to-r ${sectionMeta?.gradient || "from-white to-white/80"}`
                        : "bg-white/20",
                    )}
                    title={sections[i]?.heading}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Sections */}
      <div className="space-y-5">
        {sections.map((section, i) => (
          <SectionCard key={section.id || i} section={section} index={i} />
        ))}
      </div>
    </div>
  );
}
