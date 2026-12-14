import {
  listIndexedBooks,
  getBookById,
  ingestContentAsBook,
  uploadAndIngestTextbook,
  reindexBook,
  deleteBookKnowledge,
  getBookChapters,
  getBookTextPreview,
  getBookChunkPreviews,
} from '../services/aiStudio/bookIngestionService.js';
import {
  getDashboardStats,
} from '../services/aiStudio/aiStudioStatsService.js';
import {
  listTools,
  estimateGeneration,
  startGenerationJob,
  getJobStatus,
  listRecords,
  getRecordById,
  deleteRecord,
  duplicateRecord,
  regenerateRecord,
} from '../services/aiStudio/aiGenerationService.js';
import {
  getAiStudioSettings,
  saveProviderKey,
  testProviderKey,
  sanitizeSettingsForClient,
  listProviderOptions,
} from '../services/aiStudio/settingsService.js';
import {
  listPrompts,
  getPromptForTool,
  updatePrompt,
  rollbackPrompt,
} from '../services/aiStudio/promptService.js';
import { GENERATION_TOOLS, BOOK_PIPELINE_STAGES } from '../constants/aiContentStudio.js';
import { getBookGeneratorTools } from '../config/bookBasedTools.js';
import { runBookGeneratorBatch } from '../services/aiStudio/bookGeneratorBatchOrchestrator.js';
import {
  createBookGeneratorJob,
  getBookGeneratorJob,
  runBookGeneratorJob,
  findActiveBookGeneratorJob,
} from '../services/aiStudio/bookGeneratorJobService.js';
import { releaseGenerationLock, buildLockScopeKey } from '../services/aiStudio/bookGeneratorLockService.js';
import BookKnowledgeBase from '../models/BookKnowledgeBase.js';

function ok(res, data, status = 200) {
  return res.status(status).json({ success: true, data });
}

function err(res, message, status = 400) {
  return res.status(status).json({ success: false, message });
}

export async function getAiStudioDashboard(req, res) {
  try {
    const stats = await getDashboardStats();
    ok(res, stats);
  } catch (e) {
    err(res, e?.message || 'Failed to load dashboard', 500);
  }
}

export async function getAiStudioMeta(req, res) {
  ok(res, { tools: GENERATION_TOOLS, pipelineStages: BOOK_PIPELINE_STAGES });
}

export async function listBooks(req, res) {
  try {
    const books = await listIndexedBooks(req.query);
    ok(res, books);
  } catch (e) {
    err(res, e?.message || 'Failed to list books', 500);
  }
}

export async function getBook(req, res) {
  try {
    const book = await getBookById(req.params.id);
    if (!book) return err(res, 'Book not found', 404);
    ok(res, book);
  } catch (e) {
    err(res, e?.message || 'Failed to get book', 500);
  }
}

export async function ingestBook(req, res) {
  try {
    const { contentId } = req.body;
    if (!contentId) return err(res, 'contentId is required');
    const userId = req.user?._id || req.user?.id;
    const book = await ingestContentAsBook(contentId, userId);
    ok(res, book, 201);
  } catch (e) {
    err(res, e?.message || 'Ingestion failed', 500);
  }
}

export async function uploadTextbook(req, res) {
  try {
    const file = req.files?.pdf?.[0] || req.files?.file?.[0];
    if (!file) return err(res, 'File is required (field name: pdf or file)');
    const userId = req.user?._id || req.user?.id;
    const book = await uploadAndIngestTextbook({
      filePath: file.path,
      pdfPath: file.path,
      originalName: file.originalname,
      mimeType: file.mimetype,
      coverPath: req.files?.cover?.[0]?.path,
      meta: req.body,
      userId,
    });
    ok(res, book, 201);
  } catch (e) {
    err(res, e?.message || 'Upload failed', 500);
  }
}

export async function reindexBookHandler(req, res) {
  try {
    const userId = req.user?._id || req.user?.id;
    const book = await reindexBook(req.params.id, userId);
    ok(res, book);
  } catch (e) {
    err(res, e?.message || 'Reindex failed', 500);
  }
}

export async function deleteBookHandler(req, res) {
  try {
    const result = await deleteBookKnowledge(req.params.id);
    ok(res, result);
  } catch (e) {
    err(res, e?.message || 'Delete failed', 500);
  }
}

export async function getBookChaptersHandler(req, res) {
  try {
    const chapters = await getBookChapters(req.params.id);
    ok(res, chapters);
  } catch (e) {
    err(res, e?.message || 'Failed to load chapters', 500);
  }
}

export async function getBookTextHandler(req, res) {
  try {
    const data = await getBookTextPreview(req.params.id);
    ok(res, data);
  } catch (e) {
    err(res, e?.message || 'Failed to load text', 500);
  }
}

export async function getBookChunksHandler(req, res) {
  try {
    const chunks = await getBookChunkPreviews(req.params.id);
    ok(res, chunks);
  } catch (e) {
    err(res, e?.message || 'Failed to load chunks', 500);
  }
}

export async function getGeneratorTools(req, res) {
  ok(res, getBookGeneratorTools());
}

export async function listGeneratorBooks(req, res) {
  try {
    const books = await listIndexedBooks({ status: 'ready' });
    ok(res, books.filter((b) => b.embeddingsCreated !== false && b.chunkCount > 0));
  } catch (e) {
    err(res, e?.message || 'Failed to list books', 500);
  }
}

export async function postGenerateBatch(req, res) {
  try {
    const userId = req.user?._id || req.user?.id;
    const body = req.body || {};
    const meta = {
      toolSlug: body.toolSlug || body.tool,
      bookId: body.bookId,
      board: body.board,
      className: body.className || body.classNumber,
      subjectName: body.subjectName || body.subject,
      topicName: body.topicName || body.topic,
      subtopicName: body.subtopicName || body.subtopic,
      batchSize: body.batchSize,
      qualityTier: body.qualityTier,
      forceUnlock: body.forceUnlock,
    };

    const active = findActiveBookGeneratorJob(meta);
    if (active) {
      return res.status(409).json({
        success: false,
        locked: true,
        message: 'A batch job is already running for this scope',
        data: { jobId: active.id, status: active.status },
      });
    }

    const { conflict, jobId } = createBookGeneratorJob(meta);
    if (conflict) {
      return res.status(409).json({
        success: false,
        locked: true,
        message: 'Batch already queued',
        data: { jobId, status: 'queued' },
      });
    }

    void runBookGeneratorJob(jobId, (onProgress) =>
      runBookGeneratorBatch({ ...body, toolSlug: meta.toolSlug }, userId, onProgress),
    );

    return res.status(202).json({
      success: true,
      async: true,
      jobId,
      data: { jobId, status: 'queued' },
    });
  } catch (e) {
    err(res, e?.message || 'Batch generation failed', 500);
  }
}

export async function getBatchJob(req, res) {
  try {
    const job = getBookGeneratorJob(req.params.jobId);
    if (!job) return err(res, 'Job not found', 404);
    ok(res, {
      jobId: job.id,
      status: job.status,
      progress: job.progress,
      done: job.done,
      result: job.result,
      error: job.error,
    });
  } catch (e) {
    err(res, e?.message || 'Failed to get job', 500);
  }
}

export async function postReleaseLock(req, res) {
  try {
    // HUI-033: resolve the board exactly as runBookGeneratorBatch does, so the release key matches the lock.
    let board = req.body?.board;
    if (!req.body?.scopeKey && !board && req.body?.bookId) {
      const book = await BookKnowledgeBase.findById(req.body.bookId).select('board').lean();
      board = book?.board || '';
    }
    const scopeKey = req.body?.scopeKey || buildLockScopeKey({
      toolSlug: req.body.toolSlug || req.body.tool,
      board,
      className: req.body.className || req.body.classNumber,
      subjectName: req.body.subjectName || req.body.subject,
      topicName: req.body.topicName || req.body.topic,
      subtopicName: `${req.body.subtopicName || req.body.subtopic || ''}::book:${req.body.bookId}`,
    });
    await releaseGenerationLock(scopeKey);
    ok(res, { released: true, scopeKey });
  } catch (e) {
    err(res, e?.message || 'Release failed', 500);
  }
}

export async function getTools(req, res) {
  ok(res, listTools());
}

export async function postEstimate(req, res) {
  try {
    const est = await estimateGeneration(req.body);
    ok(res, est);
  } catch (e) {
    err(res, e?.message || 'Estimate failed', 500);
  }
}

export async function postGenerate(req, res) {
  try {
    const userId = req.user?._id || req.user?.id;
    const job = await startGenerationJob(req.body, userId);
    ok(res, job, 201);
  } catch (e) {
    err(res, e?.message || 'Generation failed', 500);
  }
}

export async function getJob(req, res) {
  try {
    const job = await getJobStatus(req.params.id);
    if (!job) return err(res, 'Job not found', 404);
    ok(res, job);
  } catch (e) {
    err(res, e?.message || 'Failed to get job', 500);
  }
}

export async function getRecords(req, res) {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = Math.min(parseInt(req.query.limit, 10) || 20, 50);
    const result = await listRecords(req.query, { page, limit });
    ok(res, result);
  } catch (e) {
    err(res, e?.message || 'Failed to list records', 500);
  }
}

export async function getRecord(req, res) {
  try {
    const record = await getRecordById(req.params.id);
    if (!record) return err(res, 'Record not found', 404);
    ok(res, record);
  } catch (e) {
    err(res, e?.message || 'Failed to get record', 500);
  }
}

export async function removeRecord(req, res) {
  try {
    await deleteRecord(req.params.id);
    ok(res, { deleted: true });
  } catch (e) {
    err(res, e?.message || 'Delete failed', 500);
  }
}

export async function duplicateRecordHandler(req, res) {
  try {
    const userId = req.user?._id || req.user?.id;
    const copy = await duplicateRecord(req.params.id, userId);
    ok(res, copy, 201);
  } catch (e) {
    err(res, e?.message || 'Duplicate failed', 500);
  }
}

export async function regenerateRecordHandler(req, res) {
  try {
    const userId = req.user?._id || req.user?.id;
    const job = await regenerateRecord(req.params.id, userId);
    ok(res, job, 201);
  } catch (e) {
    err(res, e?.message || 'Regenerate failed', 500);
  }
}

export async function patchRecordPdfMeta(req, res) {
  try {
    const { fileSizeBytes, pageCount } = req.body;
    const AiGenerationRecord = (await import('../models/AiGenerationRecord.js')).default;
    const record = await AiGenerationRecord.findByIdAndUpdate(
      req.params.id,
      {
        pdfMetadata: {
          generatedAt: new Date(),
          fileSizeBytes: fileSizeBytes || 0,
          pageCount: pageCount || 0,
        },
      },
      { new: true },
    ).lean();
    if (!record) return err(res, 'Record not found', 404);
    ok(res, record);
  } catch (e) {
    err(res, e?.message || 'Update failed', 500);
  }
}

export async function getSettings(req, res) {
  try {
    const doc = await getAiStudioSettings();
    ok(res, sanitizeSettingsForClient(doc));
  } catch (e) {
    err(res, e?.message || 'Failed to load settings', 500);
  }
}

export async function saveSettingsKey(req, res) {
  try {
    const userId = req.user?._id || req.user?.id;
    const { provider, apiKey, model, baseUrl } = req.body;
    if (!provider || !apiKey) return err(res, 'provider and apiKey are required');
    const data = await saveProviderKey({ provider, apiKey, model, baseUrl, userId });
    ok(res, data);
  } catch (e) {
    err(res, e?.message || 'Save failed', 500);
  }
}

export async function testSettingsKey(req, res) {
  try {
    const { provider } = req.body;
    if (!provider) return err(res, 'provider is required');
    const result = await testProviderKey(provider);
    ok(res, result);
  } catch (e) {
    err(res, e?.message || 'Test failed', 500);
  }
}

export async function getProviders(req, res) {
  ok(res, listProviderOptions());
}

export async function getPrompts(req, res) {
  try {
    const prompts = await listPrompts();
    ok(res, prompts);
  } catch (e) {
    err(res, e?.message || 'Failed to list prompts', 500);
  }
}

export async function getPrompt(req, res) {
  try {
    const prompt = await getPromptForTool(req.params.tool);
    if (!prompt) return err(res, 'Prompt not found', 404);
    ok(res, prompt);
  } catch (e) {
    err(res, e?.message || 'Failed to get prompt', 500);
  }
}

export async function putPrompt(req, res) {
  try {
    const userId = req.user?._id || req.user?.id;
    const doc = await updatePrompt(req.params.tool, req.body, userId);
    ok(res, doc);
  } catch (e) {
    err(res, e?.message || 'Update failed', 500);
  }
}

export async function postPromptRollback(req, res) {
  try {
    const userId = req.user?._id || req.user?.id;
    const { historyId } = req.body;
    if (!historyId) return err(res, 'historyId is required');
    const doc = await rollbackPrompt(req.params.tool, historyId, userId);
    ok(res, doc);
  } catch (e) {
    err(res, e?.message || 'Rollback failed', 500);
  }
}
