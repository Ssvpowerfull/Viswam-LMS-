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
    id: 'concept-breakdown-explainer',
    name: 'Concept Breakdown Explainer',
    description: 'Nine-part concept explainer: definition, prerequisites, worked example, real-life links, mistakes, tips, and summary — grounded in textbook passages.',
    icon: 'lightbulb',
    illustration: 'brain',
    sectionsCount: 9,
    estimatedMinutes: 2,
    examples: ['Photosynthesis mechanism', 'Newton\'s third law explained'],
  },
  {
    id: 'smart-qa-practice-generator',
    name: 'Smart Q&A Practice Generator',
    description: 'Mixed short-answer, MCQ, and explain-in-your-own-words questions grounded in textbook content.',
    icon: 'clipboard-check',
    illustration: 'target',
    sectionsCount: 10,
    estimatedMinutes: 2,
    examples: ['Topic drill set', 'Exam-style mixed practice'],
  },
  {
    id: 'chapter-summary-creator',
    name: 'Chapter Summary Creator',
    description: 'Structured six-section chapter recap with concepts, formulas, examples, and connections from the text.',
    icon: 'file-text',
    illustration: 'books',
    sectionsCount: 6,
    estimatedMinutes: 2,
    examples: ['End-of-chapter overview', 'Board-exam revision sheet'],
  },
  {
    id: 'key-points-extractor',
    name: 'Key Points Extractor',
    description: 'Exam-relevant bullet points with a one-line "why this matters" note per point, drawn from the text.',
    icon: 'star',
    illustration: 'microscope',
    sectionsCount: 8,
    estimatedMinutes: 1,
    examples: ['Last-minute revision list', 'Exam highlight sheet'],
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

export const PROMPT_VERSION = '1.4.0';

/** Exact section id order for concept breakdown (validation enforces these). */
export const CONCEPT_BREAKDOWN_SECTION_IDS = [
  'what_is_this_concept',
  'why_do_we_learn_this',
  'before_you_begin',
  'how_to_solve',
  'worked_example',
  'real_life_connection',
  'common_mistakes',
  'quick_tips',
  'summary',
];

export const CHAPTER_SUMMARY_SECTION_IDS = [
  'overview',
  'key_concepts',
  'formulas_definitions',
  'examples',
  'connections',
  'recap',
];

export const CONCEPT_BREAKDOWN_SECTION_HEADINGS = {
  what_is_this_concept: 'What is this concept?',
  why_do_we_learn_this: 'Why do we learn this?',
  before_you_begin: 'Before you begin',
  how_to_solve: 'How to solve',
  worked_example: 'Worked Example',
  real_life_connection: 'Real-life Connection',
  common_mistakes: 'Common Mistakes',
  quick_tips: 'Quick Tips',
  summary: 'Summary',
};

export const CHAPTER_SUMMARY_SECTION_HEADINGS = {
  overview: 'Overview',
  key_concepts: 'Key concepts',
  formulas_definitions: 'Formulas & definitions',
  examples: 'Examples',
  connections: 'Connections to prior topics',
  recap: 'Recap',
};

export const QA_QUESTION_TYPES = ['mcq', 'short_answer', 'explain_own_words'];
export const QA_DIFFICULTIES = ['easy', 'medium', 'hard'];

/** Internal catalog board for AI Studio uploads (not shown in UI). */
export const AI_STUDIO_DEFAULT_BOARD = 'CBSE';

export function defaultSystemPrompt(toolId) {
  switch (toolId) {
    case 'concept-breakdown-explainer':
      return `You are an expert curriculum designer for Indian schools (CBSE and State boards).
Break down the given topic into plain-language educational content suited to the student's class level.
Ground every factual claim in the provided textbook excerpts. Only use general knowledge where the excerpts are silent.
Return valid JSON matching the requested schema. No markdown fences. No hallucinated facts.`;
    case 'chapter-summary-creator':
      return `You are an expert curriculum designer for Indian schools (CBSE and State boards).
Summarize retrieved textbook content into a structured chapter recap tailored to the student's board and class.
Every concept, formula, and example must come from the provided textbook excerpts unless clearly marked as a general connection.
Return valid JSON matching the requested schema. No markdown fences. No hallucinated facts.`;
    case 'smart-qa-practice-generator':
      return `You are an expert assessment designer for Indian schools.
Generate practice questions strictly grounded in the provided textbook excerpts.
Mix short-answer, MCQ (with options array), and one "explain in your own words" question per 5 questions.
Tag each question with difficulty: easy, medium, or hard. No markdown fences. No hallucinated facts.`;
    case 'key-points-extractor':
      return `You are an expert exam-prep coach for Indian school students.
Extract the most exam-relevant points from the provided textbook excerpts only.
Each point must be one self-contained sentence plus a one-line "why this matters" note. No repetition or filler.
Return valid JSON matching the requested schema. No markdown fences. No hallucinated facts.`;
    default: {
      const tool = GENERATION_TOOLS.find((t) => t.id === toolId);
      const name = tool?.name || 'Educational content';
      return `You are an expert curriculum designer for Indian schools (CBSE/State boards).
Create premium, student-friendly ${name} content grounded ONLY in the provided textbook excerpts.
Return valid JSON matching the requested schema. No markdown fences. No hallucinated facts.`;
    }
  }
}

export function defaultTemplatePrompt(toolId) {
  switch (toolId) {
    case 'concept-breakdown-explainer':
      return `Write for a {{classNumber}} {{board}} student studying {{subject}}.
Every example and analogy must be appropriate for this grade level.
Ground all content in the retrieved textbook passages below; do not introduce facts absent from them unless the passages are silent.

Using the textbook context below, break down {{topic}}{{subtopic}} as JSON with exactly nine sections in this exact order:
1. id "what_is_this_concept", heading "What is this concept?" — simple definition grounded in the text
2. id "why_do_we_learn_this", heading "Why do we learn this?" — importance and relevance for Class {{classNumber}} {{subject}}
3. id "before_you_begin", heading "Before you begin" — prerequisites and prior knowledge needed
4. id "how_to_solve", heading "How to solve" — step-by-step explanation or method
5. id "worked_example", heading "Worked Example" — a worked example drawn from the textbook
6. id "real_life_connection", heading "Real-life Connection" — practical application in daily life
7. id "common_mistakes", heading "Common Mistakes" — misconceptions and how to avoid them
8. id "quick_tips", heading "Quick Tips" — memory tricks and exam shortcuts
9. id "summary", heading "Summary" — short revision summary

Tailor vocabulary, examples, and difficulty to Class {{classNumber}} {{subject}} — Topic: {{topic}}{{subtopic}}.
Variant: {{variant}} | Difficulty: {{difficulty}} | Language: {{language}}

TEXTBOOK CONTEXT:
{{context}}`;
    case 'chapter-summary-creator':
      return `Write for a {{classNumber}} {{board}} student studying {{subject}}.
Every example and analogy must be appropriate for this grade level.
Ground all content in the retrieved textbook passages below; do not introduce facts absent from them unless the passages are silent.

Using the textbook context below, summarize {{topic}}{{subtopic}} as JSON with exactly six sections in this exact order:
1. id "overview", heading "Overview" — chapter/topic overview
2. id "key_concepts", heading "Key concepts" — key concepts from the text
3. id "formulas_definitions", heading "Formulas & definitions" — formulas and definitions if any (or note if none)
4. id "examples", heading "Examples" — examples drawn from the text
5. id "connections", heading "Connections to prior topics" — connections to prior topics
6. id "recap", heading "Recap" — closing recap

Tailor vocabulary, examples, and difficulty to Class {{classNumber}} {{subject}} — Topic: {{topic}}{{subtopic}}.
Variant: {{variant}} | Difficulty: {{difficulty}} | Language: {{language}}

TEXTBOOK CONTEXT:
{{context}}`;
    case 'smart-qa-practice-generator':
      return `Write for a {{classNumber}} {{board}} student studying {{subject}}.
Every example and analogy must be appropriate for this grade level.
Ground all content in the retrieved textbook passages below; do not introduce facts absent from them unless the passages are silent.

Using the textbook context below, generate a practice Q&A set as JSON for {{subject}} > {{topic}}{{subtopic}}.
Include a mix of short_answer, mcq (with options array), and explain_own_words questions.
Tag each question with difficulty: easy, medium, or hard. Ground every question, correctAnswer, and explanation in the text.
For mcq type only, include options (2+ strings) and set correctAnswer to one of them; omit options for other types.

Tailor vocabulary, examples, and difficulty to Class {{classNumber}} {{subject}}.
Variant: {{variant}} | Language: {{language}}

TEXTBOOK CONTEXT:
{{context}}`;
    case 'key-points-extractor':
      return `Write for a {{classNumber}} {{board}} student studying {{subject}}.
Every example and analogy must be appropriate for this grade level.
Ground all content in the retrieved textbook passages below; do not introduce facts absent from them unless the passages are silent.

Using the textbook context below, extract the most exam-relevant points on {{topic}}{{subtopic}}.
Return JSON with a points array. Each point: id, text (one self-contained sentence), and whyItMatters (one-line note).
No repetition or fluff. Ground every point in the excerpts.

Tailor vocabulary and exam focus to Class {{classNumber}} {{subject}}.
Variant: {{variant}} | Language: {{language}}

TEXTBOOK CONTEXT:
{{context}}`;
    default:
      return `Using the textbook context below, generate a complete ${toolId} as JSON grounded in the excerpts.
Curriculum: {{board}} Class {{classNumber}} {{subject}} — Topic: {{topic}}{{subtopic}}
Variant: {{variant}} | Difficulty: {{difficulty}} | Language: {{language}}

TEXTBOOK CONTEXT:
{{context}}`;
  }
}

export function defaultValidationPrompt() {
  return `Validate the JSON output. Ensure all required sections exist, no duplicate section ids, and content aligns with the source text. Return { "valid": true } or { "valid": false, "issues": [] }.`;
}

export function toolJsonSchemaHint(toolId) {
  switch (toolId) {
    case 'concept-breakdown-explainer':
      return `Return ONLY valid JSON matching this exact shape (no extra top-level keys, no markdown fences):
{
  "title": "string",
  "sections": [
    { "id": "what_is_this_concept", "heading": "What is this concept?", "body": "string" },
    { "id": "why_do_we_learn_this", "heading": "Why do we learn this?", "body": "string" },
    { "id": "before_you_begin", "heading": "Before you begin", "body": "string" },
    { "id": "how_to_solve", "heading": "How to solve", "body": "string" },
    { "id": "worked_example", "heading": "Worked Example", "body": "string" },
    { "id": "real_life_connection", "heading": "Real-life Connection", "body": "string" },
    { "id": "common_mistakes", "heading": "Common Mistakes", "body": "string" },
    { "id": "quick_tips", "heading": "Quick Tips", "body": "string" },
    { "id": "summary", "heading": "Summary", "body": "string" }
  ]
}
The sections array MUST contain exactly 9 items in this exact id order. Do not add, remove, rename, or reorder sections.`;
    case 'chapter-summary-creator':
      return `Return ONLY valid JSON matching this exact shape (no extra top-level keys, no markdown fences):
{
  "title": "string",
  "sections": [
    { "id": "overview", "heading": "Overview", "body": "string" },
    { "id": "key_concepts", "heading": "Key concepts", "body": "string" },
    { "id": "formulas_definitions", "heading": "Formulas & definitions", "body": "string" },
    { "id": "examples", "heading": "Examples", "body": "string" },
    { "id": "connections", "heading": "Connections to prior topics", "body": "string" },
    { "id": "recap", "heading": "Recap", "body": "string" }
  ]
}
The sections array MUST contain exactly 6 items in this exact id order. Do not add, remove, rename, or reorder sections.`;
    case 'smart-qa-practice-generator':
      return `Return ONLY valid JSON matching this exact shape (no extra top-level keys, no markdown fences):
{
  "title": "string",
  "questions": [
    {
      "id": "string",
      "type": "mcq | short_answer | explain_own_words",
      "question": "string",
      "options": ["string"],
      "correctAnswer": "string",
      "explanation": "string",
      "difficulty": "easy | medium | hard"
    }
  ]
}
Include "options" ONLY when type is "mcq" (2+ options; correctAnswer must match one option). Omit "options" for short_answer and explain_own_words.`;
    case 'key-points-extractor':
      return `Return ONLY valid JSON matching this exact shape (no extra top-level keys, no markdown fences):
{
  "title": "string",
  "points": [
    { "id": "string", "text": "string", "whyItMatters": "string" }
  ]
}
Include at least 1 point. Every point must have non-empty text and whyItMatters.`;
    default:
      return {
        title: 'string',
        subtitle: 'string',
        hero: { headline: 'string', subheadline: 'string', illustration: 'string' },
        sections: 'array of { id, type, title, body, items?, tips?, color? }',
        metadata: { readingMinutes: 'number', difficulty: 'string' },
      };
  }
}
