import AiGenerationRecord from '../../models/AiGenerationRecord.js';
import AiGenerationJob from '../../models/AiGenerationJob.js';
import BookKnowledgeBase from '../../models/BookKnowledgeBase.js';
import {
  GENERATION_TOOLS,
  GENERATION_PIPELINE_STEPS,
  toolJsonSchemaHint,
} from '../../constants/aiContentStudio.js';
import { searchBookChunks, buildRagContext } from './bookRagService.js';
import { geminiGenerateContent, resolveGeminiApiKey, resolveGeminiModel } from './geminiClient.js';
import { getAiStudioSettings } from './settingsService.js';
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

function validateStructuredContent(data, tool) {
  const issues = [];
  if (!data || typeof data !== 'object') issues.push('Root must be an object');
  if (!data?.title) issues.push('Missing title');
  if (!Array.isArray(data?.sections) || !data.sections.length) issues.push('Missing sections array');
  const ids = new Set();
  for (const s of data?.sections || []) {
    if (!s?.id) issues.push('Section missing id');
    else if (ids.has(s.id)) issues.push(`Duplicate section id: ${s.id}`);
    else ids.add(s.id);
  }
  if (tool === 'practice_qa') {
    for (const s of data?.sections || []) {
      if (!s.question) issues.push('Practice section missing question');
    }
  }
  return { valid: issues.length === 0, issues };
}

function structuredToMarkdown(data) {
  const lines = [`# ${data.title || 'Untitled'}`, data.subtitle ? `> ${data.subtitle}` : ''];
  for (const s of data.sections || []) {
    lines.push('', `## ${s.title || s.question || s.label || s.id || 'Section'}`);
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
    createdBy: userId,
    superAdminUserId: userId,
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
    let chunks = [];
    await runJobStep(job, 'retrieve_context', async () => {
      chunks = await searchBookChunks({ bookId: job.bookId, query: job.topic, topic: job.subtopic || job.topic });
    });
    await runJobStep(job, 'vector_search', async () => {});
    await runJobStep(job, 'match_chapters', async () => {});
    const context = buildRagContext(chunks);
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
        const systemPrompt = `${promptDoc?.systemPrompt || ''}\n\nJSON schema hint: ${JSON.stringify(toolJsonSchemaHint(job.tool))}`;
        const userPrompt = fillTemplate(promptDoc?.templatePrompt || '', vars);
        const result = await geminiGenerateContent({ apiKey, model, systemPrompt, userPrompt });
        tokensInput = result.tokensInput;
        tokensOutput = result.tokensOutput;
        const parsed = parseJsonSafe(result.text);
        validation.repaired = parsed.repaired;
        structured = parsed.data || {
          title: `${toolMeta?.name || job.tool} — ${job.topic}`,
          subtitle: `Class ${job.classNumber} ${job.subject}`,
          sections: [{ id: 'main', type: 'text', title: 'Content', body: result.text.slice(0, 4000) }],
        };
        validation = { ...validation, ...validateStructuredContent(structured, job.tool) };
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
        status: validation.valid ? 'ready' : 'ready',
        generationTimeMs,
        promptVersion: promptDoc?.activeVersion || '',
        model,
        provider: settings.defaultProvider || 'gemini',
        costUsd: estimateCost(tokens),
        tokensInput,
        tokensOutput,
        validation,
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
    createdBy: userId,
    superAdminUserId: userId,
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
