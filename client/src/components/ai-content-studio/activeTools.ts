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
  "smart-qa-practice-generator": "Mixed practice Q&A grounded in chapter text",
  "chapter-summary-creator": "Structured six-section chapter recap",
  "key-points-extractor": "Exam-ready bullets with why-it-matters notes",
};

export function filterActiveTools(tools: AiStudioTool[]): AiStudioTool[] {
  const order = new Map(ACTIVE_TOOL_IDS.map((id, i) => [id, i]));
  return tools
    .filter((t) => ACTIVE_TOOL_IDS.includes(t.id as ActiveToolId))
    .sort((a, b) => (order.get(a.id as ActiveToolId) ?? 99) - (order.get(b.id as ActiveToolId) ?? 99));
}

export function isActiveToolId(id: string): id is ActiveToolId {
  return (ACTIVE_TOOL_IDS as readonly string[]).includes(id);
}
