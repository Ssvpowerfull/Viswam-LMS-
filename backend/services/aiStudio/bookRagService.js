import BookChunk from '../../models/BookChunk.js';
import { generateEmbedding, cosineSimilarity } from './embedding-service.js';

const TOP_K = Number(process.env.BOOK_RAG_TOP_K) || 4;
const MAX_CONTEXT = Number(process.env.BOOK_RAG_MAX_CONTEXT_CHARS) || 10000;
const CANDIDATE_LIMIT = Number(process.env.BOOK_RAG_CANDIDATE_LIMIT) || 600;

export function buildBookRetrievalQuery(scope) {
  return [scope.subjectName || scope.subject, scope.topicName || scope.topic, scope.subtopicName || scope.subtopic, scope.toolSlug]
    .filter(Boolean)
    .join(' — ');
}

function chunkContent(c) {
  return c.content || c.text || '';
}

function metadataBonus(chunk, scope) {
  let bonus = 0;
  const hay = chunkContent(chunk).toLowerCase();
  const board = String(scope.board || '').toLowerCase();
  const subject = String(scope.subjectName || scope.subject || '').toLowerCase();
  const cls = String(scope.className || scope.classNumber || '').toLowerCase();
  const topic = String(scope.topicName || scope.topic || '').toLowerCase();
  const subtopic = String(scope.subtopicName || scope.subtopic || '').toLowerCase();

  if (board && hay.includes(board)) bonus += 0.04;
  if (subject && hay.includes(subject)) bonus += 0.05;
  if (cls && hay.includes(cls)) bonus += 0.04;
  if (topic && hay.includes(topic)) bonus += 0.08;
  if (subtopic && hay.includes(subtopic)) bonus += 0.12;
  for (const t of topic.split(/\s+/).filter((w) => w.length >= 4)) {
    if (hay.includes(t)) bonus += 0.05;
  }
  return bonus;
}

export function rerankBookChunks(chunks, scope, topK = TOP_K) {
  return chunks
    .map((c) => ({ ...c, score: (c.score || 0) + metadataBonus(c, scope) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

export async function searchRelevantChunks({ query, bookId, topK = TOP_K, queryEmbedding }) {
  const candidates = await BookChunk.find({ bookId })
    .select('text content embedding chapter topic subtopic chunkIndex')
    .sort({ chunkIndex: 1 })
    .limit(CANDIDATE_LIMIT)
    .lean();

  if (!candidates.length) return [];

  const qEmb = queryEmbedding || (await generateEmbedding(query)).embedding;
  return candidates
    .map((c) => ({ ...c, score: cosineSimilarity(qEmb, c.embedding || []) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

export function formatBookContextForPrompt(chunks, meta = {}) {
  const header = [
    '<<<TEXTBOOK_INSTRUCTIONS>>>',
    'TEXTBOOK CONTENT (PRIMARY SOURCE — use this as the main factual basis):',
    'Priority: (1) Uploaded Book  (2) Uploaded Notes  (3) General knowledge only when the book is silent.',
    'Use terminology, definitions, formulae, and examples from the passages below only.',
    '<<<END_TEXTBOOK_INSTRUCTIONS>>>',
    meta.bookTitle ? `Book: ${meta.bookTitle}` : '',
    meta.subject ? `Subject: ${meta.subject}` : '',
    meta.class ? `Class: ${meta.class}` : '',
  ].filter(Boolean).join('\n');

  const blocks = chunks.map((c, i) => {
    const label = [c.chapter, c.topic, c.subtopic].filter(Boolean).join(' › ') || `Passage ${i + 1}`;
    return `[${i + 1}] (${label})\n${chunkContent(c)}`;
  });

  let body = blocks.join('\n\n');
  const combined = `${header}\n\n${body}`;
  if (combined.length <= MAX_CONTEXT) return combined;
  while (body.length > 200 && `${header}\n\n${body}`.length > MAX_CONTEXT) {
    const parts = body.split('\n\n');
    parts.pop();
    body = parts.join('\n\n');
  }
  return `${header}\n\n${body}`;
}

export function buildCurriculumTargetBlock(scope) {
  return [
    'USER-SELECTED CURRICULUM (generate content for this exact scope):',
    `Board: ${scope.board || ''}`,
    `Class: ${scope.className || scope.classNumber || ''}`,
    `Subject: ${scope.subjectName || scope.subject || ''}`,
    `Topic: ${scope.topicName || scope.topic || ''}`,
    `Sub-topic: ${scope.subtopicName || scope.subtopic || ''}`,
    `Tool: ${scope.toolSlug || scope.tool || ''}`,
    'Use the textbook passages below as the PRIMARY source. Every question and explanation must stay on this sub-topic.',
    'Ask directly about definitions, formulas, numericals, and explanations from the book — no scenario or role-play framing.',
  ].join('\n');
}

export async function retrieveBookContextForGeneration(scope) {
  const query = buildBookRetrievalQuery(scope);
  const { embedding } = await generateEmbedding(query);
  let chunks = await searchRelevantChunks({
    query,
    bookId: scope.bookId,
    queryEmbedding: embedding,
    topK: Number(scope.topK) || 12,
  });
  chunks = rerankBookChunks(chunks, scope, scope.topK || TOP_K);

  const bookContext = formatBookContextForPrompt(chunks, {
    bookTitle: scope.bookTitle,
    subject: scope.subjectName || scope.subject,
    class: scope.className || scope.classNumber,
  });
  const curriculumBlock = buildCurriculumTargetBlock(scope);
  const contextText = `${curriculumBlock}\n\n${bookContext}`;

  return {
    chunks,
    contextText,
    chunkCount: chunks.length,
    hasBookPassages: chunks.length > 0,
  };
}

export function buildBookContextTextForVariant(ragBase, scope, variantIndex) {
  const chunks = ragBase.chunks || [];
  if (!chunks.length) return ragBase.contextText;
  const topK = Number(scope.topK) || TOP_K;
  const windowSize = Math.max(2, Math.min(4, topK));
  const stride = Math.max(1, Math.floor(windowSize / 2));
  const start = ((variantIndex - 1) * stride) % chunks.length;
  const selected = Array.from({ length: Math.min(windowSize, chunks.length) }, (_, i) => chunks[(start + i) % chunks.length]);
  const bookContext = formatBookContextForPrompt(selected, {
    bookTitle: scope.bookTitle,
    subject: scope.subjectName || scope.subject,
    class: scope.className || scope.classNumber,
  });
  const curriculumBlock = buildCurriculumTargetBlock(scope);
  const variantNote = variantIndex > 1 ? `\nVariant ${variantIndex}: use a different angle while staying grounded in these passages.` : '';
  return `${curriculumBlock}${variantNote}\n\n${bookContext}`;
}

/** Legacy adapter */
export async function searchBookChunks({ bookId, query, topic, limit = 8 }) {
  const q = query || topic || '';
  const chunks = await searchRelevantChunks({ query: q, bookId, topK: limit });
  return chunks.map((c) => ({ ...c, text: chunkContent(c) }));
}

export function buildRagContext(chunks) {
  return formatBookContextForPrompt(
    (chunks || []).map((c) => ({ ...c, content: c.text || c.content })),
    {},
  ).slice(0, MAX_CONTEXT);
}
