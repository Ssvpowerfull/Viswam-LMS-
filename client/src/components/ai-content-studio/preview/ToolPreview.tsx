import { AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AiGenerationRecord } from "@/lib/ai-content-studio-api";
import type { KeyPointsContent } from "@/lib/key-points-types";
import type { SmartQaContent } from "@/lib/smart-qa-types";
import { GroundingBadge } from "../GroundingBadge";
import { ConceptBreakdownPreview } from "./ConceptBreakdownPreview";
import { ChapterSummaryPreview } from "./ChapterSummaryPreview";
import { KeyPointsExtractorPreview } from "./KeyPointsExtractorPreview";
import { PracticePreview } from "./PracticePreview";

type Section = {
  id?: string;
  heading?: string;
  body?: string;
};

type Content = {
  title?: string;
  sections?: Section[];
  questions?: SmartQaContent["questions"];
  points?: KeyPointsContent["points"];
};

const TOOL_THEMES: Record<string, { gradient: string; badge: string; shell: string }> = {
  "concept-breakdown-explainer": {
    gradient: "from-violet-500/10 via-purple-50 to-fuchsia-50",
    badge: "bg-violet-100 text-violet-800",
    shell: "bg-slate-50/80 p-2 sm:p-3",
  },
  "chapter-summary-creator": {
    gradient: "from-slate-500/10 via-gray-50 to-zinc-50",
    badge: "bg-slate-100 text-slate-800",
    shell: "bg-slate-50/80 p-2 sm:p-3",
  },
  "smart-qa-practice-generator": {
    gradient: "from-orange-500/10 via-amber-50 to-yellow-50",
    badge: "bg-orange-100 text-orange-800",
    shell: "bg-slate-50/80 p-2 sm:p-3",
  },
  "key-points-extractor": {
    gradient: "from-teal-500/10 via-emerald-50 to-cyan-50",
    badge: "bg-teal-100 text-teal-800",
    shell: "bg-slate-50/80 p-2 sm:p-3",
  },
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

function renderToolPreview(tool: string, content: Content, record: AiGenerationRecord) {
  switch (tool) {
    case "concept-breakdown-explainer":
      return (
        <ConceptBreakdownPreview
          content={content}
          meta={{
            classNumber: record.classNumber,
            subject: record.subject,
            topic: record.topic,
            subtopic: record.subtopic,
          }}
        />
      );
    case "smart-qa-practice-generator":
      return (
        <PracticePreview
          content={content}
          meta={{
            classNumber: record.classNumber,
            subject: record.subject,
            topic: record.topic,
            subtopic: record.subtopic,
          }}
        />
      );
    case "chapter-summary-creator":
      return (
        <ChapterSummaryPreview
          content={content}
          meta={{
            classNumber: record.classNumber,
            subject: record.subject,
            topic: record.topic,
            subtopic: record.subtopic,
          }}
        />
      );
    case "key-points-extractor":
      return (
        <KeyPointsExtractorPreview
          content={content}
          meta={{
            classNumber: record.classNumber,
            subject: record.subject,
            topic: record.topic,
            subtopic: record.subtopic,
          }}
        />
      );
    default:
      if (content.points?.length) return <KeyPointsExtractorPreview content={content} />;
      if (content.questions?.length) {
        return (
          <PracticePreview
            content={content}
            meta={{
              classNumber: record.classNumber,
              subject: record.subject,
              topic: record.topic,
              subtopic: record.subtopic,
            }}
          />
        );
      }
      return <ChapterSummaryPreview content={content} />;
  }
}

export function ToolPreview({ record }: { record: AiGenerationRecord }) {
  const content = (record.structuredContent || {}) as Content;
  const theme = TOOL_THEMES[record.tool] || TOOL_THEMES["concept-breakdown-explainer"];
  const isValid = record.validation?.valid !== false;
  const isPremiumShell =
    record.tool === "concept-breakdown-explainer" ||
    record.tool === "smart-qa-practice-generator" ||
    record.tool === "chapter-summary-creator" ||
    record.tool === "key-points-extractor";

  return (
    <div
      id={`ai-preview-${record._id}`}
      className={cn(
        "rounded-[24px]",
        isPremiumShell ? theme.shell : cn("bg-gradient-to-br", theme.shell, theme.gradient),
      )}
    >
      {!isPremiumShell && (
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
      )}

      {!isValid ? (
        <div className={cn(isPremiumShell && "px-2 pb-2 sm:px-4 sm:pb-4")}>
          <ValidationFailureBanner issues={record.validation?.issues} />
        </div>
      ) : (
        renderToolPreview(record.tool, content, record)
      )}
    </div>
  );
}
