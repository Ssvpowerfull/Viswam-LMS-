import {
  listIndexedBooks,
  getBookById,
  ingestContentAsBook,
  uploadAndIngestTextbook,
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
    const pdf = req.files?.pdf?.[0];
    if (!pdf) return err(res, 'PDF file is required (field name: pdf)');
    const userId = req.user?._id || req.user?.id;
    const book = await uploadAndIngestTextbook({
      pdfPath: pdf.path,
      originalName: pdf.originalname,
      coverPath: req.files?.cover?.[0]?.path,
      meta: req.body,
      userId,
    });
    ok(res, book, 201);
  } catch (e) {
    err(res, e?.message || 'Upload failed', 500);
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
