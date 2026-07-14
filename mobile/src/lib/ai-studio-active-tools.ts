import type { AiStudioTool } from '@/src/lib/ai-content-studio-api';

export const ACTIVE_TOOL_IDS = [
  'concept-breakdown-explainer',
  'smart-qa-practice-generator',
  'chapter-summary-creator',
  'key-points-extractor',
] as const;

export type ActiveToolId = (typeof ACTIVE_TOOL_IDS)[number];

export const TOOL_OUTPUT_LINES: Record<ActiveToolId, string> = {
  'concept-breakdown-explainer': 'Nine-part concept explainer from textbook passages',
  'smart-qa-practice-generator': 'Ten exam-style question types grounded in chapter text',
  'chapter-summary-creator': 'Ten-section chapter recap with exam-ready revision',
  'key-points-extractor': 'Rich exam key points with tips, examples, and related concepts',
};

export const TOOL_SELECT_COLORS: Record<
  ActiveToolId,
  { border: string; bg: string; badge: string; iconBg: string; icon: string }
> = {
  'concept-breakdown-explainer': {
    border: '#7c3aed',
    bg: '#f5f3ff',
    badge: '#7c3aed',
    iconBg: '#ede9fe',
    icon: '#6d28d9',
  },
  'smart-qa-practice-generator': {
    border: '#ea580c',
    bg: '#fff7ed',
    badge: '#ea580c',
    iconBg: '#ffedd5',
    icon: '#c2410c',
  },
  'chapter-summary-creator': {
    border: '#475569',
    bg: '#f8fafc',
    badge: '#334155',
    iconBg: '#e2e8f0',
    icon: '#334155',
  },
  'key-points-extractor': {
    border: '#0d9488',
    bg: '#f0fdfa',
    badge: '#0d9488',
    iconBg: '#ccfbf1',
    icon: '#0f766e',
  },
};

export function toolSelectColors(id: string) {
  return TOOL_SELECT_COLORS[id as ActiveToolId] || TOOL_SELECT_COLORS['concept-breakdown-explainer'];
}

export function filterActiveTools(tools: AiStudioTool[]): AiStudioTool[] {
  const order = new Map(ACTIVE_TOOL_IDS.map((id, i) => [id, i]));
  return tools
    .filter((t) => ACTIVE_TOOL_IDS.includes(t.id as ActiveToolId))
    .sort((a, b) => (order.get(a.id as ActiveToolId) ?? 99) - (order.get(b.id as ActiveToolId) ?? 99));
}
