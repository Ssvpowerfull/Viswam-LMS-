/** AI Content Studio — generation tools, pipeline stages, defaults. */

export const BOOK_PIPELINE_STAGES = [
  { id: 'upload', label: 'Upload', icon: 'upload' },
  { id: 'ocr', label: 'OCR / Text Extraction', icon: 'scan' },
  { id: 'chunking', label: 'Chunking', icon: 'layers' },
  { id: 'embeddings', label: 'Embeddings', icon: 'brain' },
  { id: 'indexed', label: 'Indexed', icon: 'database' },
  { id: 'ready', label: 'Ready', icon: 'check' },
];

export const GENERATION_TOOLS = [
  {
    id: 'concept_breakdown',
    name: 'Concept Breakdown',
    description: 'Timeline, concept cards, examples, memory tricks, and knowledge bubbles.',
    icon: 'lightbulb',
    illustration: 'brain',
    sectionsCount: 8,
    estimatedMinutes: 2,
    examples: ['Photosynthesis steps', 'Newton laws explained'],
  },
  {
    id: 'smart_study_guide',
    name: 'Smart Study Guide',
    description: 'Magazine-style guide with objectives, checkpoints, and illustrated blocks.',
    icon: 'book-open',
    illustration: 'rocket',
    sectionsCount: 10,
    estimatedMinutes: 3,
    examples: ['Chapter revision pack', 'Exam-ready summary'],
  },
  {
    id: 'practice_qa',
    name: 'Practice Q&A',
    description: 'Modern workbook with difficulty badges, hints, and answer reveals.',
    icon: 'clipboard-check',
    illustration: 'target',
    sectionsCount: 12,
    estimatedMinutes: 2,
    examples: ['Mixed difficulty drills', 'Topic-wise practice'],
  },
  {
    id: 'chapter_summary',
    name: 'Chapter Summary',
    description: 'Apple Notes × Notion style summary with callouts and concept maps.',
    icon: 'file-text',
    illustration: 'books',
    sectionsCount: 6,
    estimatedMinutes: 2,
    examples: ['End-of-chapter recap', 'Quick revision'],
  },
  {
    id: 'key_points',
    name: 'Key Points',
    description: 'Premium revision sheet with sticky notes, formulas, and exam tips.',
    icon: 'star',
    illustration: 'microscope',
    sectionsCount: 7,
    estimatedMinutes: 1,
    examples: ['Formula cards', 'Last-minute revision'],
  },
  {
    id: 'mind_map',
    name: 'Mind Map',
    description: 'Visual concept map with branches, colors, and relationships.',
    icon: 'git-branch',
    illustration: 'dna',
    sectionsCount: 5,
    estimatedMinutes: 2,
    examples: ['Topic web', 'Chapter connections'],
  },
  {
    id: 'flashcards',
    name: 'Flashcards',
    description: 'Flip cards with prompts, answers, and memory hooks.',
    icon: 'layers',
    illustration: 'lightbulb',
    sectionsCount: 20,
    estimatedMinutes: 2,
    examples: ['Vocabulary deck', 'Definition cards'],
  },
  {
    id: 'timeline',
    name: 'Timeline',
    description: 'Chronological events with illustrations and context.',
    icon: 'clock',
    illustration: 'history',
    sectionsCount: 8,
    estimatedMinutes: 2,
    examples: ['Historical events', 'Process sequence'],
  },
  {
    id: 'case_study',
    name: 'Case Study',
    description: 'Real-world scenario with analysis, questions, and takeaways.',
    icon: 'briefcase',
    illustration: 'earth',
    sectionsCount: 6,
    estimatedMinutes: 3,
    examples: ['Science application', 'Social studies case'],
  },
];

export const GENERATION_PIPELINE_STEPS = [
  { id: 'retrieve_context', label: 'Retrieving textbook context…' },
  { id: 'vector_search', label: 'Vector search…' },
  { id: 'match_chapters', label: 'Matching chapters…' },
  { id: 'inject_rag', label: 'Injecting RAG context…' },
  { id: 'generate', label: 'Generating structured content…' },
  { id: 'validate_json', label: 'Validating JSON…' },
  { id: 'save', label: 'Saving record…' },
  { id: 'completed', label: 'Completed.' },
];

export const LLM_PROVIDERS = [
  'gemini',
  'openai',
  'claude',
  'azure',
  'groq',
  'deepseek',
];

export const PROMPT_VERSION = '1.0.0';

/** Internal catalog board for AI Studio uploads (not shown in UI). */
export const AI_STUDIO_DEFAULT_BOARD = 'CBSE';

export function defaultSystemPrompt(toolId) {
  const tool = GENERATION_TOOLS.find((t) => t.id === toolId);
  const name = tool?.name || 'Educational content';
  return `You are an expert curriculum designer for Indian schools (CBSE/State boards).
Create premium, student-friendly ${name} content grounded ONLY in the provided textbook excerpts.
Return valid JSON matching the requested schema. No markdown fences. No hallucinated facts.`;
}

export function defaultTemplatePrompt(toolId) {
  return `Using the textbook context below, generate a complete ${toolId} as JSON.
Include rich sections: titles, body text, tips, examples, illustrations hints (emoji or short labels), and memory tricks where appropriate.
Curriculum: {{board}} Class {{classNumber}} {{subject}} — Topic: {{topic}}{{subtopic}}
Variant: {{variant}} | Difficulty: {{difficulty}} | Language: {{language}}

TEXTBOOK CONTEXT:
{{context}}`;
}

export function defaultValidationPrompt() {
  return `Validate the JSON output. Ensure all required sections exist, no duplicate section ids, and content aligns with the source text. Return { "valid": true } or { "valid": false, "issues": [] }.`;
}

export function toolJsonSchemaHint(toolId) {
  const base = {
    title: 'string',
    subtitle: 'string',
    hero: { headline: 'string', subheadline: 'string', illustration: 'string' },
    sections: 'array of { id, type, title, body, items?, tips?, color? }',
    metadata: { readingMinutes: 'number', difficulty: 'string' },
  };
  switch (toolId) {
    case 'practice_qa':
      return { ...base, sections: 'array of { id, question, difficulty, hint, answer, xp }' };
    case 'flashcards':
      return { ...base, sections: 'array of { id, front, back, memoryTrick }' };
    case 'mind_map':
      return { ...base, sections: 'array of { id, label, children: [] }' };
    case 'timeline':
      return { ...base, sections: 'array of { id, year, title, description, illustration }' };
    default:
      return base;
  }
}
