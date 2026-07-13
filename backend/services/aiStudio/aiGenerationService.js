import AiGenerationRecord from '../../models/AiGenerationRecord.js';
import AiGenerationJob from '../../models/AiGenerationJob.js';
import BookKnowledgeBase from '../../models/BookKnowledgeBase.js';
import {
  GENERATION_TOOLS,
  GENERATION_PIPELINE_STEPS,
  toolJsonSchemaHint,
  CONCEPT_BREAKDOWN_SECTION_IDS,
  CHAPTER_SUMMARY_SECTION_IDS,
  QA_QUESTION_TYPES,
  QA_DIFFICULTIES,
} from '../../constants/aiContentStudio.js';
import { retrieveBookContextForGeneration, buildBookContextTextForVariant } from './bookRagService.js';
import { geminiGenerateContent, resolveGeminiApiKey, resolveGeminiModel } from './geminiClient.js';
import { getAiStudioSettings } from './settingsService.js';
import { mongoActorFields } from './actorId.js';
import { getPromptForTool, fillTemplate } from './promptService.js';

function parseJsonSafe(text) {
  const cleaned = String(text || '')
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return { data: JSON.parse(cleaned), repaired: false };
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return { data: JSON.parse(match[0]), repaired: true };
      } catch {
        return { data: null, repaired: false };
      }
    }
    return { data: null, repaired: false };
  }
}

const STRUCTURED_TOOLS = new Set([
  'concept-breakdown-explainer',
  'smart-qa-practice-generator',
  'chapter-summary-creator',
  'key-points-extractor',
]);

const MAX_VALIDATION_ATTEMPTS = 3;

function assertExactKeys(obj, allowedKeys, label, issues) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    issues.push(`${label} must be an object`);
    return;
  }
  const keys = Object.keys(obj);
  for (const k of allowedKeys) {
    if (!keys.includes(k)) issues.push(`${label} missing required key: ${k}`);
  }
  for (const k of keys) {
    if (!allowedKeys.includes(k)) issues.push(`${label} has unexpected key: ${k}`);
  }
}

function validateOrderedSectionTool(data, expectedIds, toolLabel) {
  const issues = [];
  const count = expectedIds.length;
  assertExactKeys(data, ['title', 'sections'], 'Root', issues);
  if (!data?.title || !String(data.title).trim()) issues.push('Missing or empty title');
  if (!Array.isArray(data?.sections)) {
    issues.push('Missing sections array');
    return { valid: false, issues };
  }
  if (data.sections.length !== count) {
    issues.push(`sections must contain exactly ${count} items (got ${data.sections.length})`);
  }
  for (let i = 0; i < Math.min(data.sections.length, count); i += 1) {
    const s = data.sections[i];
    const expectedId = expectedIds[i];
    if (!s || typeof s !== 'object') {
      issues.push(`Section ${i + 1} must be an object`);
      continue;
    }
    const sectionKeys = Object.keys(s);
    for (const k of ['id', 'heading', 'body']) {
      if (!sectionKeys.includes(k)) issues.push(`Section ${i + 1} missing ${k}`);
    }
    for (const k of sectionKeys) {
      if (!['id', 'heading', 'body'].includes(k)) issues.push(`Section ${i + 1} has unexpected key: ${k}`);
    }
    if (s.id !== expectedId) {
      issues.push(`Section ${i + 1} id must be "${expectedId}" (got "${s.id}")`);
    }
    if (!s.heading || !String(s.heading).trim()) issues.push(`Section "${expectedId}" missing heading`);
    if (!s.body || !String(s.body).trim()) issues.push(`Section "${expectedId}" missing body`);
  }
  if (data.sections.length > count) {
    issues.push(`sections must not contain more than ${count} items`);
  }
  return { valid: issues.length === 0, issues };
}

function validateStructuredContent(data, tool) {
  if (!STRUCTURED_TOOLS.has(tool)) {
    const issues = [];
    if (!data || typeof data !== 'object') issues.push('Root must be an object');
    if (!data?.title) issues.push('Missing title');
    if (!Array.isArray(data?.sections) || !data.sections.length) issues.push('Missing sections array');
    return { valid: issues.length === 0, issues };
  }

  if (!data || typeof data !== 'object') {
    return { valid: false, issues: ['Root must be an object'] };
  }

  if (tool === 'concept-breakdown-explainer') {
    return validateOrderedSectionTool(data, CONCEPT_BREAKDOWN_SECTION_IDS, 'concept-breakdown-explainer');
  }
  if (tool === 'chapter-summary-creator') {
    return validateOrderedSectionTool(data, CHAPTER_SUMMARY_SECTION_IDS, 'chapter-summary-creator');
  }

  if (tool === 'smart-qa-practice-generator') {
    const issues = [];
    assertExactKeys(data, ['title', 'questions'], 'Root', issues);
    if (!data?.title || !String(data.title).trim()) issues.push('Missing or empty title');
    if (!Array.isArray(data?.questions)) {
      issues.push('Missing questions array');
      return { valid: false, issues };
    }
    if (!data.questions.length) issues.push('questions must contain at least 1 item');
    const qIds = new Set();
    for (const [i, q] of data.questions.entries()) {
      const label = `Question ${i + 1}`;
      if (!q || typeof q !== 'object') {
        issues.push(`${label} must be an object`);
        continue;
      }
      const baseKeys = ['id', 'type', 'question', 'correctAnswer', 'explanation', 'difficulty'];
      for (const k of baseKeys) {
        if (!(k in q)) issues.push(`${label} missing ${k}`);
      }
      if (q.id) {
        if (qIds.has(q.id)) issues.push(`Duplicate question id: ${q.id}`);
        else qIds.add(q.id);
      } else {
        issues.push(`${label} missing id`);
      }
      if (!QA_QUESTION_TYPES.includes(q.type)) {
        issues.push(`${label} type must be one of: ${QA_QUESTION_TYPES.join(', ')}`);
      }
      if (!QA_DIFFICULTIES.includes(q.difficulty)) {
        issues.push(`${label} difficulty must be one of: ${QA_DIFFICULTIES.join(', ')}`);
      }
      if (!q.question || !String(q.question).trim()) issues.push(`${label} missing question`);
      if (!q.correctAnswer || !String(q.correctAnswer).trim()) issues.push(`${label} missing correctAnswer`);
      if (!q.explanation || !String(q.explanation).trim()) issues.push(`${label} missing explanation`);
      const qKeys = Object.keys(q);
      const allowed = q.type === 'mcq' ? [...baseKeys, 'options'] : baseKeys;
      for (const k of qKeys) {
        if (!allowed.includes(k)) issues.push(`${label} has unexpected key: ${k}`);
      }
      if (q.type === 'mcq') {
        if (!Array.isArray(q.options) || q.options.length < 2) {
          issues.push(`${label} mcq must have options array with at least 2 items`);
        } else if (!q.options.includes(q.correctAnswer)) {
          issues.push(`${label} correctAnswer must match one of the mcq options`);
        }
      } else if ('options' in q) {
        issues.push(`${label} options must be omitted when type is not mcq`);
      }
    }
    return { valid: issues.length === 0, issues };
  }

  if (tool === 'key-points-extractor') {
    const issues = [];
    assertExactKeys(data, ['title', 'points'], 'Root', issues);
    if (!data?.title || !String(data.title).trim()) issues.push('Missing or empty title');
    if (!Array.isArray(data?.points)) {
      issues.push('Missing points array');
      return { valid: false, issues };
    }
    if (!data.points.length) issues.push('points must contain at least 1 item');
    const pIds = new Set();
    for (const [i, p] of data.points.entries()) {
      const label = `Point ${i + 1}`;
      if (!p || typeof p !== 'object') {
        issues.push(`${label} must be an object`);
        continue;
      }
      assertExactKeys(p, ['id', 'text', 'whyItMatters'], label, issues);
      if (p.id) {
        if (pIds.has(p.id)) issues.push(`Duplicate point id: ${p.id}`);
        else pIds.add(p.id);
      } else {
        issues.push(`${label} missing id`);
      }
      if (!p.text || !String(p.text).trim()) issues.push(`${label} missing text`);
      if (!p.whyItMatters || !String(p.whyItMatters).trim()) issues.push(`${label} missing whyItMatters`);
    }
    return { valid: issues.length === 0, issues };
  }

  return { valid: false, issues: ['Unknown structured tool'] };
}

function structuredToMarkdown(data) {
  const lines = [`# ${data.title || 'Untitled'}`];
  if (Array.isArray(data.points) && data.points.length) {
    for (const p of data.points) {
      lines.push('', `- ${p.text || ''}`);
      if (p.whyItMatters) lines.push(`  *Why it matters:* ${p.whyItMatters}`);
    }
    return lines.filter(Boolean).join('\n');
  }
  if (Array.isArray(data.questions) && data.questions.length) {
    for (const [i, q] of data.questions.entries()) {
      lines.push('', `## Question ${i + 1} (${q.type || 'question'})`);
      if (q.difficulty) lines.push(`*Difficulty:* ${q.difficulty}`);
      if (q.question) lines.push(`**Q:** ${q.question}`);
      if (Array.isArray(q.options) && q.options.length) {
        for (const opt of q.options) lines.push(`- ${opt}`);
      }
      if (q.correctAnswer) lines.push(`**Answer:** ${q.correctAnswer}`);
      if (q.explanation) lines.push(`*Explanation:* ${q.explanation}`);
    }
    return lines.filter(Boolean).join('\n');
  }
  for (const s of data.sections || []) {
    lines.push('', `## ${s.heading || s.title || s.question || s.label || s.id || 'Section'}`);
    if (s.body) lines.push(s.body);
    if (s.question) lines.push(`**Q:** ${s.question}`);
    if (s.hint) lines.push(`*Hint:* ${s.hint}`);
    if (s.answer) lines.push(`**A:** ${s.answer}`);
    if (s.front) lines.push(`**Front:** ${s.front}`);
    if (s.back) lines.push(`**Back:** ${s.back}`);
    if (Array.isArray(s.items)) {
      for (const item of s.items) lines.push(`- ${typeof item === 'string' ? item : item?.text || JSON.stringify(item)}`);
    }
  }
  return lines.filter(Boolean).join('\n');
}

function estimateCost(tokens, provider = 'gemini') {
  if (provider === 'gemini') return Math.round((tokens / 1_000_000) * 0.35 * 10000) / 10000;
  return 0;
}

export async function estimateGeneration({ tool, variants = 1, batchSize = 1 }) {
  const meta = GENERATION_TOOLS.find((t) => t.id === tool);
  const baseTokens = 4000;
  const est = baseTokens * variants * batchSize;
  return {
    estimatedTokens: est,
    estimatedCostUsd: estimateCost(est),
    estimatedTimeMs: (meta?.estimatedMinutes || 2) * 60 * 1000 * variants,
  };
}

async function runJobStep(job, stepId, fn) {
  const step = job.steps.find((s) => s.step === stepId);
  if (step) {
    step.status = 'active';
    step.startedAt = new Date();
  }
  job.progress = Math.min(95, job.progress + 8);
  await job.save();
  await fn();
  if (step) {
    step.status = 'done';
    step.completedAt = new Date();
  }
  await job.save();
}

export async function startGenerationJob(payload, userId) {
  const {
    bookId,
    tool,
    board,
    classNumber,
    subject,
    topic,
    subtopic = '',
    variants = 1,
    difficulty = 'medium',
    language = 'en',
    creativity = 0.7,
    batchSize = 1,
  } = payload;

  const book = await BookKnowledgeBase.findById(bookId).lean();
  if (!book || book.status !== 'ready') throw new Error('Book is not indexed and ready');
  if (!GENERATION_TOOLS.some((t) => t.id === tool)) {
    throw new Error(`Unknown or unsupported tool: ${tool}`);
  }

  const est = await estimateGeneration({ tool, variants, batchSize });
  const job = await AiGenerationJob.create({
    bookId,
    contentId: book.contentId,
    tool,
    board: board || book.board || '',
    classNumber: classNumber || book.classNumber,
    subject: subject || book.subject,
    topic,
    subtopic,
    variants,
    difficulty,
    language,
    creativity,
    batchSize,
    status: 'queued',
    steps: GENERATION_PIPELINE_STEPS.map((s) => ({ step: s.id, label: s.label, status: 'pending' })),
    estimatedCostUsd: est.estimatedCostUsd,
    estimatedTokens: est.estimatedTokens,
    ...mongoActorFields(userId),
  });

  void executeGenerationJob(job._id).catch((err) => {
    console.error('[AI Studio] job failed:', err?.message || err);
  });

  return job.toObject();
}

export async function executeGenerationJob(jobId) {
  const job = await AiGenerationJob.findById(jobId);
  if (!job) return;

  job.status = 'running';
  job.startedAt = new Date();
  job.progress = 5;
  await job.save();

  const settings = await getAiStudioSettings();
  const providerRow = (settings.providers || []).find((p) => p.provider === settings.defaultProvider || p.provider === 'gemini');
  const apiKey = resolveGeminiApiKey(providerRow);
  const model = resolveGeminiModel(providerRow);
  const promptDoc = await getPromptForTool(job.tool);
  const toolMeta = GENERATION_TOOLS.find((t) => t.id === job.tool);

  try {
    const book = await BookKnowledgeBase.findById(job.bookId).lean();
    const ragScope = {
      bookId: job.bookId,
      bookTitle: book?.title || '',
      board: job.board,
      classNumber: job.classNumber,
      className: job.classNumber,
      subject: job.subject,
      subjectName: job.subject,
      topic: job.topic,
      topicName: job.topic,
      subtopic: job.subtopic,
      subtopicName: job.subtopic,
      toolSlug: job.tool,
    };

    let ragBase = null;
    await runJobStep(job, 'retrieve_context', async () => {
      ragBase = await retrieveBookContextForGeneration(ragScope);
    });
    await runJobStep(job, 'vector_search', async () => {});
    await runJobStep(job, 'match_chapters', async () => {});
    const ragChunkCount = ragBase?.chunkCount || 0;
    const bookTextUsed = Boolean(ragBase?.hasBookPassages);
    await runJobStep(job, 'inject_rag', async () => {});

    const recordIds = [];
    let totalTokens = 0;
    let totalCost = 0;

    for (let v = 1; v <= job.variants; v++) {
      const started = Date.now();
      let structured = null;
      let validation = { valid: true, issues: [], repaired: false };
      let tokensInput = 0;
      let tokensOutput = 0;

      await runJobStep(job, 'generate', async () => {
        const context = buildBookContextTextForVariant(ragBase, ragScope, v);
        const vars = {
          board: job.board,
          classNumber: job.classNumber,
          subject: job.subject,
          topic: job.topic,
          subtopic: job.subtopic ? ` / ${job.subtopic}` : '',
          variant: String(v),
          difficulty: job.difficulty,
          language: job.language,
          context,
        };
        const schemaHint = toolJsonSchemaHint(job.tool);
        const schemaHintText = typeof schemaHint === 'string' ? schemaHint : JSON.stringify(schemaHint);
        const systemPrompt = `${promptDoc?.systemPrompt || ''}\n\nJSON schema hint:\n${schemaHintText}`;
        const baseUserPrompt = fillTemplate(promptDoc?.templatePrompt || '', vars);

        validation = { valid: false, issues: [], repaired: false };
        structured = null;

        for (let attempt = 1; attempt <= MAX_VALIDATION_ATTEMPTS; attempt += 1) {
          const retryNote =
            attempt > 1
              ? `\n\nYour last output was invalid because: ${validation.issues.join('; ')}. Fix this and return valid JSON only.`
              : '';
          const userPrompt = `${baseUserPrompt}${retryNote}`;
          const result = await geminiGenerateContent({ apiKey, model, systemPrompt, userPrompt });
          tokensInput += result.tokensInput;
          tokensOutput += result.tokensOutput;
          const parsed = parseJsonSafe(result.text);
          validation.repaired = parsed.repaired;
          if (!parsed.data) {
            validation.issues = ['Response was not valid JSON'];
            structured = null;
          } else {
            structured = parsed.data;
            validation = { ...validation, ...validateStructuredContent(structured, job.tool) };
          }
          if (validation.valid) break;
        }

        if (!validation.valid) {
          structured = structured || {
            title: `${toolMeta?.name || job.tool} — ${job.topic}`,
            _parseError: true,
          };
        }
      });

      await runJobStep(job, 'validate_json', async () => {});

      const generationTimeMs = Date.now() - started;
      const tokens = tokensInput + tokensOutput;
      totalTokens += tokens;
      totalCost += estimateCost(tokens);

      const record = await AiGenerationRecord.create({
        bookId: job.bookId,
        contentId: job.contentId,
        jobId: job._id,
        tool: job.tool,
        toolName: toolMeta?.name || job.tool,
        sourceType: 'book_rag',
        reviewStatus: 'approved',
        title: structured?.title || `${job.topic} — Variant ${v}`,
        board: job.board,
        classNumber: job.classNumber,
        subject: job.subject,
        topic: job.topic,
        subtopic: job.subtopic,
        variant: v,
        difficulty: job.difficulty,
        language: job.language,
        creativity: job.creativity,
        structuredContent: structured,
        markdown: structuredToMarkdown(structured),
        status: validation.valid ? 'ready' : 'error',
        generationTimeMs,
        promptVersion: promptDoc?.activeVersion || '',
        model,
        provider: settings.defaultProvider || 'gemini',
        costUsd: estimateCost(tokens),
        tokensInput,
        tokensOutput,
        validation,
        ragChunkCount,
        bookTextUsed,
        metadata: {
          bookId: String(job.bookId),
          bookTitle: book?.title || '',
          bookGenerator: true,
          ragChunkCount,
          bookTextUsed,
          structuredContent: structured,
          formatSource: 'bookRag',
          generationVariant: v,
          qualityTier: job.qualityTier || 'balanced',
          geminiModel: model,
        },
        thumbnailUrl: '',
        createdBy: job.createdBy,
        superAdminUserId: job.superAdminUserId,
      });
      recordIds.push(record._id);
      await runJobStep(job, 'save', async () => {});
    }

    const completed = job.steps.find((s) => s.step === 'completed');
    if (completed) {
      completed.status = 'done';
      completed.completedAt = new Date();
    }
    job.status = 'completed';
    job.progress = 100;
    job.recordIds = recordIds;
    job.actualTokens = totalTokens;
    job.actualCostUsd = totalCost;
    job.completedAt = new Date();
    await job.save();
  } catch (err) {
    job.status = 'failed';
    job.errorMessage = err?.message || 'Generation failed';
    job.completedAt = new Date();
    const active = job.steps.find((s) => s.status === 'active');
    if (active) active.status = 'error';
    await job.save();
  }
}

export async function getJobStatus(jobId) {
  return AiGenerationJob.findById(jobId).lean();
}

export async function listRecords(filters = {}, { page = 1, limit = 20 } = {}) {
  const q = {};
  if (filters.bookId) q.bookId = filters.bookId;
  if (filters.tool) q.tool = filters.tool;
  if (filters.board) q.board = filters.board;
  if (filters.classNumber) q.classNumber = filters.classNumber;
  if (filters.subject) q.subject = filters.subject;
  if (filters.topic) q.topic = new RegExp(filters.topic, 'i');
  if (filters.status) q.status = filters.status;
  if (filters.search) {
    q.$or = [
      { title: new RegExp(filters.search, 'i') },
      { topic: new RegExp(filters.search, 'i') },
    ];
  }
  const skip = (Math.max(1, page) - 1) * limit;
  const [items, total] = await Promise.all([
    AiGenerationRecord.find(q).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    AiGenerationRecord.countDocuments(q),
  ]);
  return { items, total, page, limit, hasMore: skip + items.length < total };
}

export async function getRecordById(id) {
  return AiGenerationRecord.findById(id).lean();
}

export async function deleteRecord(id) {
  return AiGenerationRecord.findByIdAndDelete(id);
}

export async function duplicateRecord(id, userId) {
  const src = await AiGenerationRecord.findById(id).lean();
  if (!src) throw new Error('Record not found');
  const copy = await AiGenerationRecord.create({
    ...src,
    _id: undefined,
    title: `${src.title} (copy)`,
    variant: (src.variant || 1) + 1,
    ...mongoActorFields(userId),
  });
  return copy.toObject();
}

export async function regenerateRecord(id, userId) {
  const src = await AiGenerationRecord.findById(id).lean();
  if (!src) throw new Error('Record not found');
  return startGenerationJob(
    {
      bookId: src.bookId,
      tool: src.tool,
      board: src.board,
      classNumber: src.classNumber,
      subject: src.subject,
      topic: src.topic,
      subtopic: src.subtopic,
      variants: 1,
      difficulty: src.difficulty,
      language: src.language,
      creativity: src.creativity,
    },
    userId,
  );
}

export function listTools() {
  return GENERATION_TOOLS;
}

export { validateStructuredContent, structuredToMarkdown };
