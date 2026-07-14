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
    description: 'Ten exam-style question types — MCQ, True/False, Fill blank, Match, Short/Long answer, Explain, Case study, Assertion-Reason, and Sequence — grounded in textbook content.',
    icon: 'clipboard-check',
    illustration: 'target',
    sectionsCount: 10,
    estimatedMinutes: 2,
    examples: ['Topic drill set', 'Exam-style mixed practice'],
  },
  {
    id: 'chapter-summary-creator',
    name: 'Chapter Summary Creator',
    description: 'Structured ten-section chapter recap — overview, concepts, terms, formulas, examples, applications, mistakes, exam tips, and revision.',
    icon: 'file-text',
    illustration: 'books',
    sectionsCount: 10,
    estimatedMinutes: 2,
    examples: ['End-of-chapter overview', 'Board-exam revision sheet'],
  },
  {
    id: 'key-points-extractor',
    name: 'Key Points Extractor',
    description: 'Exam-ready key points with importance, exam frequency, difficulty, memory tips, examples, and related concepts.',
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

export const PROMPT_VERSION = '1.7.0';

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
  'chapter_overview',
  'key_concepts',
  'important_terms',
  'formulas_rules',
  'worked_examples',
  'real_life_applications',
  'common_mistakes',
  'exam_tips',
  'quick_revision',
  'chapter_recap',
];

export const CHAPTER_SUMMARY_SECTION_HEADINGS = {
  chapter_overview: 'Chapter Overview',
  key_concepts: 'Key Concepts',
  important_terms: 'Important Terms',
  formulas_rules: 'Formulas & Rules',
  worked_examples: 'Worked Examples',
  real_life_applications: 'Real-life Applications',
  common_mistakes: 'Common Mistakes',
  exam_tips: 'Exam Tips',
  quick_revision: 'Quick Revision',
  chapter_recap: 'Chapter Recap',
};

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

export const KEY_POINT_IMPORTANCE_LABELS = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

export const KEY_POINT_EXAM_FREQUENCY_LABELS = {
  frequently_asked: 'Frequently Asked',
  important: 'Important',
  revision: 'Revision',
};

export const KEY_POINT_DIFFICULTY_LABELS = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
};

export const QA_QUESTION_TYPES = [
  'mcq',
  'true_false',
  'fill_blank',
  'match_following',
  'short_answer',
  'long_answer',
  'explain',
  'case_based',
  'assertion_reason',
  'sequence',
];

/** @deprecated Accept on ingest only — normalize to `explain`. */
export const QA_LEGACY_TYPE_ALIASES = {
  explain_own_words: 'explain',
};

export const QA_QUESTION_TYPE_LABELS = {
  mcq: 'Multiple Choice',
  true_false: 'True / False',
  fill_blank: 'Fill in the Blank',
  match_following: 'Match the Following',
  short_answer: 'Short Answer',
  long_answer: 'Long Answer',
  explain: 'Explain in Own Words',
  case_based: 'Case Study',
  assertion_reason: 'Assertion & Reason',
  sequence: 'Arrange in Order',
};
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
      return `You are an expert assessment designer for Indian schools (CBSE and State boards).
Generate practice questions strictly grounded in the provided textbook excerpts.
Use a variety of question types: mcq, true_false, fill_blank, match_following, short_answer, long_answer, explain, case_based, assertion_reason, and sequence.
Tag each question with difficulty: easy, medium, or hard. No markdown fences. No hallucinated facts.`;
    case 'key-points-extractor':
      return `You are an expert exam-prep coach for Indian school students.
Extract exam-relevant key points from the provided textbook excerpts only.
Each point must include a short title, full description, importance, exam frequency, difficulty, memory tip, textbook example, and related concept.
No repetition or filler. Return valid JSON matching the requested schema. No markdown fences. No hallucinated facts.`;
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

Using the textbook context below, summarize {{topic}}{{subtopic}} as JSON with exactly ten sections in this exact order:
1. id "chapter_overview", heading "Chapter Overview" — brief introduction to the chapter
2. id "key_concepts", heading "Key Concepts" — main ideas students should understand
3. id "important_terms", heading "Important Terms" — definitions and vocabulary
4. id "formulas_rules", heading "Formulas & Rules" — important formulas, rules, or note if none
5. id "worked_examples", heading "Worked Examples" — textbook examples with explanations
6. id "real_life_applications", heading "Real-life Applications" — practical uses of the concept
7. id "common_mistakes", heading "Common Mistakes" — frequent errors and corrections
8. id "exam_tips", heading "Exam Tips" — revision and exam strategies
9. id "quick_revision", heading "Quick Revision" — bullet-point revision notes
10. id "chapter_recap", heading "Chapter Recap" — final summary of the chapter

Tailor vocabulary, examples, and difficulty to Class {{classNumber}} {{subject}} — Topic: {{topic}}{{subtopic}}.
Variant: {{variant}} | Difficulty: {{difficulty}} | Language: {{language}}

TEXTBOOK CONTEXT:
{{context}}`;
    case 'smart-qa-practice-generator':
      return `Write for a {{classNumber}} {{board}} student studying {{subject}}.
Every example and analogy must be appropriate for this grade level.
Ground all content in the retrieved textbook passages below; do not introduce facts absent from them unless the passages are silent.

Using the textbook context below, generate a practice Q&A set as JSON for {{subject}} > {{topic}}{{subtopic}}.
Include a balanced mix of these types (use the exact type slugs):
- mcq — multiple choice with options array (2+ options; correctAnswer must match one option)
- true_false — statement with correctAnswer "True" or "False"
- fill_blank — sentence with ____ blank(s); correctAnswer string or array; optional blanks array
- match_following — pairs array [{ left, right }] of correct matches; include correctAnswer summary
- short_answer — brief factual answer
- long_answer — detailed model answer; optional rubricPoints array
- explain — explain in own words; optional rubricPoints
- case_based — caseText paragraph plus follow-up question
- assertion_reason — assertion and reason fields (CBSE-style); correctAnswer names the A/R relationship
- sequence — items [{ id, text }] plus correctOrder array of ids in correct sequence

Ground every question, correctAnswer, and explanation in the text. Aim for 8–12 questions covering multiple types.

Tailor vocabulary, examples, and difficulty to Class {{classNumber}} {{subject}}.
Variant: {{variant}} | Language: {{language}}

TEXTBOOK CONTEXT:
{{context}}`;
    case 'key-points-extractor':
      return `Write for a {{classNumber}} {{board}} student studying {{subject}}.
Every example must be appropriate for this grade level.
Ground all content in the retrieved textbook passages below; do not introduce facts absent from them unless the passages are silent.

Using the textbook context below, extract exam-relevant key points on {{topic}}{{subtopic}}.
Return JSON with a points array. Each point must include:
- pointNumber (integer, display order starting at 1)
- title (short heading)
- description (main concept — one or two sentences)
- importance ("high" | "medium" | "low")
- examFrequency ("frequently_asked" | "important" | "revision")
- difficulty ("easy" | "medium" | "hard")
- rememberTip (memory trick or shortcut)
- example (small example from the textbook)
- relatedConcept (related topic or prior chapter link)

Aim for 6–10 points. No repetition. Ground every field in the excerpts.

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
    { "id": "chapter_overview", "heading": "Chapter Overview", "body": "string" },
    { "id": "key_concepts", "heading": "Key Concepts", "body": "string" },
    { "id": "important_terms", "heading": "Important Terms", "body": "string" },
    { "id": "formulas_rules", "heading": "Formulas & Rules", "body": "string" },
    { "id": "worked_examples", "heading": "Worked Examples", "body": "string" },
    { "id": "real_life_applications", "heading": "Real-life Applications", "body": "string" },
    { "id": "common_mistakes", "heading": "Common Mistakes", "body": "string" },
    { "id": "exam_tips", "heading": "Exam Tips", "body": "string" },
    { "id": "quick_revision", "heading": "Quick Revision", "body": "string" },
    { "id": "chapter_recap", "heading": "Chapter Recap", "body": "string" }
  ]
}
The sections array MUST contain exactly 10 items in this exact id order. Do not add, remove, rename, or reorder sections.`;
    case 'smart-qa-practice-generator':
      return `Return ONLY valid JSON matching this exact shape (no extra top-level keys, no markdown fences):
{
  "title": "string",
  "questions": [
    {
      "id": "string",
      "type": "mcq | true_false | fill_blank | match_following | short_answer | long_answer | explain | case_based | assertion_reason | sequence",
      "difficulty": "easy | medium | hard",
      "explanation": "string",
      "question": "string",
      "correctAnswer": "string or string[]",
      "options": ["string"],
      "blanks": [{ "answer": "string" }],
      "pairs": [{ "left": "string", "right": "string" }],
      "caseText": "string",
      "assertion": "string",
      "reason": "string",
      "items": [{ "id": "string", "text": "string" }],
      "correctOrder": ["id"],
      "rubricPoints": ["string"]
    }
  ]
}
Include ONLY the keys required for each question type:
- mcq: id, type, difficulty, explanation, question, options, correctAnswer
- true_false: id, type, difficulty, explanation, question, correctAnswer ("True" or "False")
- fill_blank: id, type, difficulty, explanation, question (with ____), correctAnswer; optional blanks
- match_following: id, type, difficulty, explanation, question, pairs, correctAnswer
- short_answer: id, type, difficulty, explanation, question, correctAnswer
- long_answer: id, type, difficulty, explanation, question, correctAnswer; optional rubricPoints
- explain: id, type, difficulty, explanation, question, correctAnswer; optional rubricPoints
- case_based: id, type, difficulty, explanation, caseText, question, correctAnswer; optional rubricPoints
- assertion_reason: id, type, difficulty, explanation, assertion, reason, correctAnswer; question optional
- sequence: id, type, difficulty, explanation, question, items, correctOrder, correctAnswer
Use type slug "explain" (not explain_own_words). Include at least 8 questions with varied types.`;
    case 'key-points-extractor':
      return `Return ONLY valid JSON matching this exact shape (no extra top-level keys, no markdown fences):
{
  "title": "string",
  "points": [
    {
      "pointNumber": 1,
      "title": "string",
      "description": "string",
      "importance": "high | medium | low",
      "examFrequency": "frequently_asked | important | revision",
      "difficulty": "easy | medium | hard",
      "rememberTip": "string",
      "example": "string",
      "relatedConcept": "string"
    }
  ]
}
Include at least 6 points. pointNumber must be unique positive integers (1, 2, 3…). Use exact enum slugs for importance, examFrequency, and difficulty.`;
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
