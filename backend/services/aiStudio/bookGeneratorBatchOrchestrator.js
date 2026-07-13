import BookKnowledgeBase from '../../models/BookKnowledgeBase.js';
import AiGenerationRecord from '../../models/AiGenerationRecord.js';
import {
  GENERATION_TOOLS,
  toolJsonSchemaHint,
} from '../../constants/aiContentStudio.js';
import {
  isBookBasedToolSlug,
  BOOK_GENERATOR_MAX_BATCH_SIZE,
  BOOK_GENERATOR_SLOT_MAX_ATTEMPTS,
  batchConcurrencyForTool,
} from '../../config/bookBasedTools.js';
import { retrieveBookContextForGeneration, buildBookContextTextForVariant } from './bookRagService.js';
import { acquireGenerationLock, releaseGenerationLock, buildLockScopeKey } from './bookGeneratorLockService.js';
import { geminiGenerateContent, resolveGeminiApiKey, resolveGeminiModel } from './geminiClient.js';
import { mongoActorFields } from './actorId.js';
import { getAiStudioSettings } from './settingsService.js';
import { getPromptForTool, fillTemplate } from './promptService.js';
import { validateStructuredContent, structuredToMarkdown } from './aiGenerationService.js';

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

async function loadHistoricalQuestions(scope) {
  const rows = await AiGenerationRecord.find({
    bookId: scope.bookId,
    tool: scope.toolSlug,
    topic: scope.topicName || scope.topic,
    subtopic: scope.subtopicName || scope.subtopic,
  })
    .select('structuredContent title')
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  const avoid = [];
  for (const r of rows) {
    const sc = r.structuredContent || {};
    if (Array.isArray(sc.questions)) {
      for (const q of sc.questions) {
        if (q?.question) avoid.push(q.question);
      }
    }
    if (r.title) avoid.push(r.title);
  }
  return avoid;
}

async function generateSlot({
  scope,
  ragBase,
  variantIndex,
  apiKey,
  model,
  promptDoc,
  toolMeta,
  avoidList,
  userId,
}) {
  const context = buildBookContextTextForVariant(ragBase, scope, variantIndex);
  const avoidNote = avoidList.length
    ? `\n\nAvoid duplicating these prior questions/topics:\n${avoidList.slice(0, 30).map((q) => `- ${q}`).join('\n')}`
    : '';

  const vars = {
    board: scope.board,
    classNumber: scope.className || scope.classNumber,
    subject: scope.subjectName || scope.subject,
    topic: scope.topicName || scope.topic,
    subtopic: scope.subtopicName || scope.subtopic ? ` / ${scope.subtopicName || scope.subtopic}` : '',
    variant: String(variantIndex),
    difficulty: scope.difficulty || 'medium',
    language: scope.language || 'en',
    context: `${context}${avoidNote}`,
  };

  const schemaHint = toolJsonSchemaHint(scope.toolSlug);
  const schemaHintText = typeof schemaHint === 'string' ? schemaHint : JSON.stringify(schemaHint);
  const systemPrompt = `${promptDoc?.systemPrompt || ''}\n\nTEXTBOOK-GROUNDED GENERATION (mandatory):\n- Use REFERENCE TEXTBOOK CONTENT as PRIMARY source.\n- Do NOT generate generic off-topic filler.\n\nJSON schema hint:\n${schemaHintText}`;
  const baseUserPrompt = fillTemplate(promptDoc?.templatePrompt || '', vars);

  let structured = null;
  let validation = { valid: false, issues: [] };
  let tokensInput = 0;
  let tokensOutput = 0;

  for (let attempt = 1; attempt <= BOOK_GENERATOR_SLOT_MAX_ATTEMPTS; attempt += 1) {
    const retryNote = attempt > 1 ? `\n\nFix validation issues: ${validation.issues.join('; ')}` : '';
    const result = await geminiGenerateContent({
      apiKey,
      model,
      systemPrompt,
      userPrompt: `${baseUserPrompt}${retryNote}`,
    });
    tokensInput += result.tokensInput;
    tokensOutput += result.tokensOutput;
    const parsed = parseJsonSafe(result.text);
    structured = parsed.data;
    validation = validateStructuredContent(structured, scope.toolSlug);
    if (validation.valid) break;
  }

  const record = await AiGenerationRecord.create({
    bookId: scope.bookId,
    contentId: scope.contentId || undefined,
    tool: scope.toolSlug,
    toolName: toolMeta?.name || scope.toolSlug,
    sourceType: 'book_rag',
    reviewStatus: 'approved',
    title: structured?.title || `${scope.topicName || scope.topic} — #${variantIndex}`,
    board: scope.board,
    classNumber: scope.className || scope.classNumber,
    subject: scope.subjectName || scope.subject,
    topic: scope.topicName || scope.topic,
    subtopic: scope.subtopicName || scope.subtopic,
    variant: variantIndex,
    structuredContent: structured || {},
    markdown: structuredToMarkdown(structured || {}),
    status: validation.valid ? 'ready' : 'error',
    model,
    provider: 'gemini',
    tokensInput,
    tokensOutput,
    ragChunkCount: ragBase.chunkCount,
    bookTextUsed: ragBase.hasBookPassages,
    validation,
    metadata: {
      bookId: String(scope.bookId),
      bookTitle: scope.bookTitle,
      bookGenerator: true,
      ragChunkCount: ragBase.chunkCount,
      bookTextUsed: ragBase.hasBookPassages,
      structuredContent: structured,
      formatSource: 'bookRag',
      generationVariant: variantIndex,
      qualityTier: scope.qualityTier || 'balanced',
      geminiModel: model,
    },
    ...mongoActorFields(userId),
  });

  await BookKnowledgeBase.findByIdAndUpdate(scope.bookId, {
    $inc: { 'generationStats.totalGenerations': 1, [`generationStats.toolBreakdown.${scope.toolSlug}`]: 1 },
    'generationStats.lastGeneratedAt': new Date(),
  });

  return { record, validation, tokensInput, tokensOutput };
}

async function runPool(items, concurrency, fn) {
  const results = [];
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const i = idx;
      idx += 1;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
  return results;
}

export async function runBookGeneratorBatch(params, userId, onProgress) {
  const {
    toolSlug,
    bookId,
    board = 'CBSE',
    className,
    classNumber,
    subjectName,
    subject,
    topicName,
    topic,
    subtopicName,
    subtopic,
    batchSize = 5,
    qualityTier = 'balanced',
    forceUnlock = false,
  } = params;

  if (!isBookBasedToolSlug(toolSlug)) throw new Error(`Unsupported tool: ${toolSlug}`);
  const size = Math.min(Math.max(1, Number(batchSize) || 1), BOOK_GENERATOR_MAX_BATCH_SIZE);

  const book = await BookKnowledgeBase.findById(bookId).lean();
  if (!book) throw new Error('Book not found');
  if (book.status !== 'ready' || !(book.embeddingsCreated || book.chunkCount > 0)) {
    throw new Error('Book is not indexed and ready');
  }

  const scope = {
    toolSlug,
    bookId,
    contentId: book.contentId,
    bookTitle: book.title,
    board: board || book.board || 'CBSE',
    className: className || classNumber || book.classNumber,
    classNumber: className || classNumber || book.classNumber,
    subjectName: subjectName || subject || book.subject,
    subject: subjectName || subject || book.subject,
    topicName: topicName || topic,
    topic: topicName || topic,
    subtopicName: subtopicName || subtopic,
    subtopic: subtopicName || subtopic,
    qualityTier,
  };

  const lockScope = buildLockScopeKey({
    ...scope,
    subtopicName: `${scope.subtopicName || scope.subtopic || ''}::book:${bookId}`,
  });

  if (forceUnlock) await releaseGenerationLock(lockScope);
  const lock = await acquireGenerationLock(lockScope, userId);
  if (!lock.acquired) {
    return { success: false, locked: true, message: 'Another batch is running for this book and scope' };
  }

  try {
    onProgress?.('Loading textbook context…');
    const ragBase = await retrieveBookContextForGeneration(scope);
    const historical = await loadHistoricalQuestions(scope);
    const settings = await getAiStudioSettings();
    const providerRow = (settings.providers || []).find((p) => p.provider === 'gemini');
    const apiKey = resolveGeminiApiKey(providerRow);
    const model = resolveGeminiModel(providerRow);
    const promptDoc = await getPromptForTool(toolSlug);
    const toolMeta = GENERATION_TOOLS.find((t) => t.id === toolSlug);

    const slots = Array.from({ length: size }, (_, i) => i + 1);
    const concurrency = batchConcurrencyForTool(toolSlug, qualityTier);
    const batchAvoid = [...historical];
    const records = [];
    let failedCount = 0;
    let lastError = null;
    let totalIn = 0;
    let totalOut = 0;

    const results = await runPool(slots, concurrency, async (slot, i) => {
      onProgress?.(`Generating ${i + 1}/${size}…`);
      try {
        const { record, validation, tokensInput, tokensOutput } = await generateSlot({
          scope,
          ragBase,
          variantIndex: slot,
          apiKey,
          model,
          promptDoc,
          toolMeta,
          avoidList: batchAvoid,
          userId,
        });
        totalIn += tokensInput;
        totalOut += tokensOutput;
        if (!validation.valid) failedCount += 1;
        if (Array.isArray(record.structuredContent?.questions)) {
          for (const q of record.structuredContent.questions) {
            if (q?.question) batchAvoid.push(q.question);
          }
        }
        return record;
      } catch (err) {
        failedCount += 1;
        lastError = err?.message || String(err);
        console.error('[batch] slot failed:', lastError);
        return null;
      }
    });

    for (const r of results) {
      if (r && r.status === 'ready') records.push(r);
    }

    const recordIds = records.map((r) => String(r._id));

    return {
      success: records.length > 0,
      savedCount: records.length,
      recordIds,
      failedCount,
      lastError: records.length > 0 ? null : lastError,
      records: records.map((r) => r.toObject?.() || r),
      ragChunkCount: ragBase.chunkCount,
      bookTextUsed: ragBase.hasBookPassages,
      tokenUsage: { input: totalIn, output: totalOut },
    };
  } finally {
    await releaseGenerationLock(lockScope);
  }
}
