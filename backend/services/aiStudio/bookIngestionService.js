import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import BookKnowledgeBase from '../../models/BookKnowledgeBase.js';
import BookChunk from '../../models/BookChunk.js';
import Content from '../../models/Content.js';
import Subject from '../../models/Subject.js';
import { BOOK_PIPELINE_STAGES, AI_STUDIO_DEFAULT_BOARD } from '../../constants/aiContentStudio.js';
import { geminiEmbedText, resolveGeminiApiKey, resolveGeminiModel } from './geminiClient.js';
import { getAiStudioSettings } from './settingsService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsRoot = path.join(__dirname, '../../uploads');

function initPipeline() {
  return BOOK_PIPELINE_STAGES.map((s) => ({
    stage: s.id,
    status: 'pending',
    progress: 0,
    message: '',
  }));
}

async function updateStage(book, stageId, patch) {
  const idx = book.pipeline.findIndex((p) => p.stage === stageId);
  if (idx >= 0) {
    book.pipeline[idx] = { ...book.pipeline[idx].toObject?.() || book.pipeline[idx], ...patch };
  }
  await book.save();
}

function resolveLocalFile(fileUrl) {
  if (!fileUrl) return null;
  if (fileUrl.startsWith('/uploads/')) {
    const local = path.join(uploadsRoot, fileUrl.replace(/^\/uploads\//, ''));
    return fs.existsSync(local) ? local : null;
  }
  return null;
}

async function extractPdfText(buffer) {
  const mod = await import('pdf-parse');
  const pdfParse = mod.default || mod;
  const data = await pdfParse(buffer);
  return { text: data.text || '', pages: data.numpages || 0 };
}

function chunkText(text, chunkSize = 1200, overlap = 150) {
  const normalized = String(text || '').replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  const chunks = [];
  let i = 0;
  while (i < normalized.length) {
    const slice = normalized.slice(i, i + chunkSize);
    chunks.push(slice);
    i += Math.max(1, chunkSize - overlap);
  }
  return chunks;
}

export async function listIndexedBooks(filters = {}) {
  const q = {};
  if (filters.status) q.status = filters.status;
  if (filters.board) q.board = filters.board;
  if (filters.subject) q.subject = filters.subject;
  if (filters.classNumber) q.classNumber = filters.classNumber;
  return BookKnowledgeBase.find(q).sort({ updatedAt: -1 }).lean();
}

export async function getBookById(id) {
  return BookKnowledgeBase.findById(id).lean();
}

async function resolveSubjectForUpload(subjectName, classNumber) {
  const boardNorm = AI_STUDIO_DEFAULT_BOARD;
  const name = String(subjectName || '').trim();
  if (!name) throw new Error('Subject is required');

  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let subjectDoc = await Subject.findOne({
    board: boardNorm,
    name: { $regex: new RegExp(`^${escaped}$`, 'i') },
    isActive: { $ne: false },
  });

  if (!subjectDoc) {
    try {
      subjectDoc = await Subject.create({
        name,
        board: boardNorm,
        classNumber: String(classNumber || '').trim(),
        productCode: boardNorm,
        isActive: true,
        createdBy: 'super-admin',
      });
    } catch {
      subjectDoc = await Subject.findOne({
        board: boardNorm,
        name: { $regex: new RegExp(`^${escaped}$`, 'i') },
      });
    }
  }
  if (!subjectDoc) throw new Error('Could not resolve subject for this textbook');
  return subjectDoc;
}

export async function uploadAndIngestTextbook({ pdfPath, originalName, coverPath, meta, userId }) {
  const { title, classNumber, subject, topic, description } = meta || {};
  if (!title?.trim()) throw new Error('Title is required');
  if (!String(classNumber || '').trim()) throw new Error('Class is required');
  if (!subject?.trim()) throw new Error('Subject is required');
  if (!pdfPath) throw new Error('PDF file is required');

  const { uploadContentFileToConfiguredStorage } = await import('../cloud-storage.js');
  const { normalizeStoredUploadPath } = await import('../../utils/mediaUrl.js');

  const uploaded = await uploadContentFileToConfiguredStorage({
    localPath: pdfPath,
    originalName: originalName || 'textbook.pdf',
    mimeType: 'application/pdf',
    folder: 'content',
  });
  const fileUrl = normalizeStoredUploadPath(uploaded.fileUrl) || uploaded.fileUrl;

  let thumbnailUrl = '';
  if (coverPath) {
    const coverUp = await uploadContentFileToConfiguredStorage({
      localPath: coverPath,
      originalName: 'cover.jpg',
      mimeType: 'image/jpeg',
      folder: 'content/thumbnails',
    });
    thumbnailUrl = normalizeStoredUploadPath(coverUp.fileUrl) || coverUp.fileUrl;
    await fs.promises.unlink(coverPath).catch(() => {});
  }

  if (uploaded.shouldDeleteLocal && pdfPath) {
    await fs.promises.unlink(pdfPath).catch(() => {});
  }

  const subjectDoc = await resolveSubjectForUpload(subject, classNumber);

  const content = await Content.create({
    title: title.trim(),
    description: description?.trim() || `AI Content Studio textbook — ${subject}`,
    type: 'TextBook',
    board: AI_STUDIO_DEFAULT_BOARD,
    subject: subjectDoc._id,
    classNumber: String(classNumber).trim(),
    topic: topic?.trim() || '',
    date: new Date(),
    fileUrl,
    thumbnailUrl: thumbnailUrl || undefined,
    isExclusive: true,
    createdBy: 'super-admin',
    contentChannel: 'curriculum',
    superAdminUserId: userId,
  });

  const book = await ingestContentAsBook(content._id, userId);
  if (book?._id) {
    await BookKnowledgeBase.findByIdAndUpdate(book._id, {
      board: '',
      subject: String(subject).trim(),
      classNumber: String(classNumber).trim(),
    });
    const updated = await BookKnowledgeBase.findById(book._id).lean();
    return updated || book;
  }
  return book;
}

export async function ingestContentAsBook(contentId, userId) {
  const content = await Content.findById(contentId).lean();
  if (!content) throw new Error('Content not found');
  if (!content.fileUrl) throw new Error('Content has no PDF file');

  let book = await BookKnowledgeBase.findOne({ contentId });
  if (!book) {
    book = await BookKnowledgeBase.create({
      contentId,
      title: content.title || 'Untitled book',
      board: content.board || '',
      productCode: content.productCode || '',
      subject: content.subject || '',
      classNumber: String(content.classNumber || ''),
      coverImageUrl: content.thumbnailUrl || '',
      fileUrl: content.fileUrl,
      status: 'processing',
      pipeline: initPipeline(),
      createdBy: userId,
      superAdminUserId: userId,
    });
  } else {
    book.status = 'processing';
    book.pipeline = initPipeline();
    book.errorMessage = '';
    await book.save();
    await BookChunk.deleteMany({ bookId: book._id });
  }

  void processBookIngestion(book._id).catch((err) => {
    console.error('[AI Studio] ingestion failed:', err?.message || err);
  });

  return book.toObject();
}

export async function processBookIngestion(bookId) {
  const book = await BookKnowledgeBase.findById(bookId);
  if (!book) return;

  try {
    await updateStage(book, 'upload', { status: 'active', progress: 30, startedAt: new Date(), message: 'Reading file…' });
    const localPath = resolveLocalFile(book.fileUrl);
    if (!localPath) throw new Error('PDF file not found on server. Re-upload via Content Studio.');
    const buffer = fs.readFileSync(localPath);
    book.storageBytes = buffer.length;
    await updateStage(book, 'upload', { status: 'done', progress: 100, completedAt: new Date() });

    await updateStage(book, 'ocr', { status: 'active', progress: 20, startedAt: new Date(), message: 'Extracting text…' });
    const { text, pages } = await extractPdfText(buffer);
    book.pageCount = pages;
    await updateStage(book, 'ocr', { status: 'done', progress: 100, completedAt: new Date() });

    await updateStage(book, 'chunking', { status: 'active', progress: 10, startedAt: new Date() });
    const chunks = chunkText(text);
    book.chunkCount = chunks.length;
    book.tokenEstimate = Math.ceil(text.length / 4);
    await updateStage(book, 'chunking', { status: 'done', progress: 100, completedAt: new Date() });

    const settings = await getAiStudioSettings();
    const provider = (settings.providers || []).find((p) => p.provider === 'gemini');
    const apiKey = resolveGeminiApiKey(provider);
    const embedModel = settings.embeddingModel || 'text-embedding-004';

    await updateStage(book, 'embeddings', { status: 'active', progress: 0, startedAt: new Date() });
    const docs = [];
    for (let i = 0; i < chunks.length; i++) {
      let embedding = [];
      try {
        if (apiKey) {
          embedding = await geminiEmbedText({ apiKey, model: embedModel, text: chunks[i] });
        }
      } catch {
        /* fallback: store chunk without embedding */
      }
      docs.push({
        bookId: book._id,
        contentId: book.contentId,
        chunkIndex: i,
        text: chunks[i],
        tokenCount: Math.ceil(chunks[i].length / 4),
        embedding,
        embeddingModel: embedding.length ? embedModel : '',
      });
      const pct = Math.round(((i + 1) / Math.max(chunks.length, 1)) * 100);
      await updateStage(book, 'embeddings', { progress: pct, message: `Embedding chunk ${i + 1}/${chunks.length}` });
    }
    if (docs.length) await BookChunk.insertMany(docs);

    await updateStage(book, 'embeddings', { status: 'done', progress: 100, completedAt: new Date() });
    await updateStage(book, 'indexed', { status: 'done', progress: 100, completedAt: new Date(), startedAt: new Date() });
    await updateStage(book, 'ready', { status: 'done', progress: 100, completedAt: new Date(), startedAt: new Date() });

    book.status = 'ready';
    book.indexedAt = new Date();
    await book.save();
  } catch (err) {
    book.status = 'error';
    book.errorMessage = err?.message || 'Ingestion failed';
    const active = book.pipeline.find((p) => p.status === 'active');
    if (active) {
      active.status = 'error';
      active.message = book.errorMessage;
    }
    await book.save();
  }
}
