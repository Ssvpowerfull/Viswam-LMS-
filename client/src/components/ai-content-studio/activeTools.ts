import type { AiStudioTool } from "@/lib/ai-content-studio-api";

/** Single place to control which tools appear in the wizard / default history filter. */
export const ACTIVE_TOOL_IDS = [
  "concept-breakdown-explainer",
  "smart-qa-practice-generator",
  "chapter-summary-creator",
  "key-points-extractor",
] as const;

export type ActiveToolId = (typeof ACTIVE_TOOL_IDS)[number];

/** One-line output description shown on tool picker cards. */
export const TOOL_OUTPUT_LINES: Record<ActiveToolId, string> = {
  "concept-breakdown-explainer": "Nine-part concept explainer from textbook passages",
  "smart-qa-practice-generator": "Ten exam-style question types grounded in chapter text",
  "chapter-summary-creator": "Ten-section chapter recap with exam-ready revision",
  "key-points-extractor": "Rich exam key points with tips, examples, and related concepts",
};

/** Visual selection state per tool — border, badge, and icon colors. */
export const TOOL_SELECT_THEMES: Record<
  ActiveToolId,
  {
    selectedCard: string;
    idleCard: string;
    iconWrap: string;
    badge: string;
    dot: string;
    banner: string;
  }
> = {
  "concept-breakdown-explainer": {
    selectedCard: "border-violet-500 bg-violet-50 ring-2 ring-violet-200 shadow-sm shadow-violet-100",
    idleCard: "border-slate-200 hover:border-violet-200 hover:bg-slate-50/80",
    iconWrap: "bg-violet-100 text-violet-700",
    badge: "bg-violet-600",
    dot: "bg-violet-500",
    banner: "border-violet-200 bg-violet-50 text-violet-900",
  },
  "smart-qa-practice-generator": {
    selectedCard: "border-orange-500 bg-orange-50 ring-2 ring-orange-200 shadow-sm shadow-orange-100",
    idleCard: "border-slate-200 hover:border-orange-200 hover:bg-slate-50/80",
    iconWrap: "bg-orange-100 text-orange-700",
    badge: "bg-orange-600",
    dot: "bg-orange-500",
    banner: "border-orange-200 bg-orange-50 text-orange-900",
  },
  "chapter-summary-creator": {
    selectedCard: "border-slate-600 bg-slate-50 ring-2 ring-slate-300 shadow-sm shadow-slate-200",
    idleCard: "border-slate-200 hover:border-slate-400 hover:bg-slate-50/80",
    iconWrap: "bg-slate-200 text-slate-700",
    badge: "bg-slate-700",
    dot: "bg-slate-600",
    banner: "border-slate-300 bg-slate-50 text-slate-900",
  },
  "key-points-extractor": {
    selectedCard: "border-teal-500 bg-teal-50 ring-2 ring-teal-200 shadow-sm shadow-teal-100",
    idleCard: "border-slate-200 hover:border-teal-200 hover:bg-slate-50/80",
    iconWrap: "bg-teal-100 text-teal-700",
    badge: "bg-teal-600",
    dot: "bg-teal-500",
    banner: "border-teal-200 bg-teal-50 text-teal-900",
  },
};

export function toolSelectTheme(id: string) {
  return TOOL_SELECT_THEMES[id as ActiveToolId] || TOOL_SELECT_THEMES["concept-breakdown-explainer"];
}

export function filterActiveTools(tools: AiStudioTool[]): AiStudioTool[] {
  const order = new Map(ACTIVE_TOOL_IDS.map((id, i) => [id, i]));
  return tools
    .filter((t) => ACTIVE_TOOL_IDS.includes(t.id as ActiveToolId))
    .sort((a, b) => (order.get(a.id as ActiveToolId) ?? 99) - (order.get(b.id as ActiveToolId) ?? 99));
}

export function isActiveToolId(id: string): id is ActiveToolId {
  return (ACTIVE_TOOL_IDS as readonly string[]).includes(id);
}
