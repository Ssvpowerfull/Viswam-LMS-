import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { signSpacesUrl } from '../cloud-storage.js';
import BookKnowledgeBase from '../../models/BookKnowledgeBase.js';
import BookChunk from '../../models/BookChunk.js';
import Content from '../../models/Content.js';
import Subject from '../../models/Subject.js';
import { BOOK_PIPELINE_STAGES, AI_STUDIO_DEFAULT_BOARD } from '../../constants/aiContentStudio.js';
import { generateEmbedding } from './embedding-service.js';
import {
  extractTextFromUpload,
  splitIntoChapters,
  chunkChapterText,
} from './bookTextExtraction.js';
import { mongoActorFields } from './actorId.js';
import { localPathFromFileUrl, readLocalUploadBuffer } from '../../utils/contentFileSize.js';
import { resolveContentCatalogMeta, resolveContentCatalogMetaSync, isWeakContentTitle } from './contentCatalogMeta.js';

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
  const fromUrl = localPathFromFileUrl(fileUrl);
  return fromUrl && fs.existsSync(fromUrl) ? fromUrl : null;
}

function guessMimeFromUrl(url, fallback = 'application/pdf') {
  const u = String(url || '').toLowerCase();
  if (u.includes('.docx')) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (u.includes('.txt')) return 'text/plain';
  return fallback;
}

async function loadBookFileBuffer(book) {
  const fileUrl = book.fileUrl;
  if (!fileUrl) throw new Error('Book has no file URL linked');

  const localRead = await readLocalUploadBuffer(fileUrl);
  if (localRead?.buffer?.length) {
    return {
      buffer: localRead.buffer,
      mimeType: localRead.upstreamType || book.mimeType || guessMimeFromUrl(fileUrl),
    };
  }

  const localPath = resolveLocalFile(fileUrl);
  if (localPath) {
    const buffer = fs.readFileSync(localPath);
    return { buffer, mimeType: book.mimeType || guessMimeFromUrl(fileUrl) };
  }

  let fetchUrl = String(fileUrl).trim();
  if (!fetchUrl.startsWith('http://') && !fetchUrl.startsWith('https://')) {
    const base = String(process.env.OTT_VIDEO_PUBLIC_BASE_URL || process.env.API_PUBLIC_BASE_URL || '').trim();
    if (base && fetchUrl.startsWith('/')) {
      fetchUrl = `${base.replace(/\/$/, '')}${fetchUrl}`;
    } else {
      throw new Error(
        'Book file not found on this server. Re-upload the PDF in Content Studio, or import from a URL the backend can reach.',
      );
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120000);
  try {
    const res = await fetch(signSpacesUrl(fetchUrl), { signal: controller.signal });
    if (!res.ok) {
      throw new Error(
        `Could not download PDF (HTTP ${res.status}). Ensure the file URL is reachable from the backend.`,
      );
    }
    const buffer = Buffer.from(await res.arrayBuffer());
    if (!buffer.length) throw new Error('Downloaded file is empty');
    const mimeType =
      res.headers.get('content-type')?.split(';')[0]?.trim() ||
      book.mimeType ||
      guessMimeFromUrl(fetchUrl);
    return { buffer, mimeType };
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('Timed out downloading book file. Try again or re-upload the PDF locally.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function extractPdfText(buffer) {
  const { extractPdfText: extract } = await import('./bookTextExtraction.js');
  return extract(buffer);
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

async function enrichBooksFromContent(books) {
  if (!books.length) return books;

  const contentIds = books.map((b) => b.contentId).filter(Boolean);
  const contents = await Content.find({ _id: { $in: contentIds } }).lean();
  const contentById = new Map(contents.map((c) => [String(c._id), c]));

  const subjectIds = [
    ...new Set(
      contents
        .map((c) => (c.subject ? String(c.subject) : ''))
        .filter((id) => id && /^[a-f0-9]{24}$/i.test(id)),
    ),
  ];
  const subjectDocs = subjectIds.length
    ? await Subject.find({ _id: { $in: subjectIds } }).select('name classNumber board').lean()
    : [];
  const subjectById = new Map(subjectDocs.map((s) => [String(s._id), s]));

  return Promise.all(
    books.map(async (book) => {
      const content = contentById.get(String(book.contentId));
      if (!content) return book;

      const subjectDoc = content.subject
        ? subjectById.get(String(content.subject)) || null
        : null;
      const meta = resolveContentCatalogMetaSync(content, subjectDoc);

      const subjectLooksLikeId = /^[a-f0-9]{24}$/i.test(String(book.subject || '').trim());
      const needsEnrich =
        isWeakContentTitle(book.title) ||
        !String(book.classNumber || '').trim() ||
        !String(book.subject || '').trim() ||
        subjectLooksLikeId;

      if (!needsEnrich) return book;

      const patch = {};
      if (isWeakContentTitle(book.title) && meta.title) patch.title = meta.title;
      if (!String(book.classNumber || '').trim() && meta.classNumber) patch.classNumber = meta.classNumber;
      if ((!String(book.subject || '').trim() || subjectLooksLikeId) && meta.subject) {
        patch.subject = meta.subject;
      }
      if (!String(book.board || '').trim() && meta.board) patch.board = meta.board;

      if (Object.keys(patch).length) {
        await BookKnowledgeBase.findByIdAndUpdate(book._id, patch);
        return { ...book, ...patch };
      }
      return book;
    }),
  );
}

export async function listIndexedBooks(filters = {}) {
  const q = {};
  if (filters.status) q.status = filters.status;
  if (filters.board) q.board = filters.board;
  if (filters.subject) q.subject = filters.subject;
  if (filters.classNumber) q.classNumber = filters.classNumber;
  const books = await BookKnowledgeBase.find(q).sort({ updatedAt: -1 }).lean();
  return enrichBooksFromContent(books);
}

export async function getBookChapters(id) {
  const book = await BookKnowledgeBase.findById(id).select('chapters title').lean();
  if (!book) throw new Error('Book not found');
  return book.chapters || [];
}

export async function getBookTextPreview(id, max = 50000) {
  const book = await BookKnowledgeBase.findById(id).select('extractedText title').lean();
  if (!book) throw new Error('Book not found');
  const text = book.extractedText || '';
  return { title: book.title, text: text.slice(0, max), length: text.length };
}

export async function getBookChunkPreviews(id, limit = 100) {
  return BookChunk.find({ bookId: id })
    .sort({ chunkIndex: 1 })
    .limit(limit)
    .select('chunkIndex chapter topic subtopic text wordCount tokenCount embeddingModel')
    .lean();
}

export async function reindexBook(bookId, userId) {
  const book = await BookKnowledgeBase.findById(bookId);
  if (!book) throw new Error('Book not found');
  book.status = 'processing';
  book.pipeline = initPipeline();
  book.errorMessage = '';
  await book.save();
  await BookChunk.deleteMany({ bookId });
  void processBookIngestion(book._id).catch((err) => {
    console.error('[AI Studio] reindex failed:', err?.message || err);
  });
  return book.toObject();
}

export async function deleteBookKnowledge(bookId) {
  await BookChunk.deleteMany({ bookId });
  const book = await BookKnowledgeBase.findByIdAndDelete(bookId);
  if (!book) throw new Error('Book not found');
  return { deleted: true };
}

export async function indexBook(bookId) {
  return processBookIngestion(bookId);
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

export async function getBookById(id) {
  return BookKnowledgeBase.findById(id).lean();
}

export async function uploadAndIngestTextbook({ pdfPath, filePath, originalName, coverPath, meta, userId, mimeType }) {
  const uploadPath = filePath || pdfPath;
  const { title, classNumber, subject, topic, description, board } = meta || {};
  if (!title?.trim()) throw new Error('Title is required');
  if (!String(classNumber || '').trim()) throw new Error('Class is required');
  if (!subject?.trim()) throw new Error('Subject is required');
  if (!uploadPath) throw new Error('File is required');

  const buffer = fs.readFileSync(uploadPath);
  const extracted = await extractTextFromUpload(buffer, mimeType || 'application/pdf', originalName);

  const { uploadContentFileToConfiguredStorage } = await import('../cloud-storage.js');
  const { normalizeStoredUploadPath } = await import('../../utils/mediaUrl.js');

  const uploaded = await uploadContentFileToConfiguredStorage({
    localPath: uploadPath,
    originalName: originalName || 'textbook.pdf',
    mimeType: mimeType || extracted.mimeType || 'application/pdf',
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

  if (uploaded.shouldDeleteLocal && uploadPath) {
    await fs.promises.unlink(uploadPath).catch(() => {});
  }

  const subjectDoc = await resolveSubjectForUpload(subject, classNumber);

  const content = await Content.create({
    title: title.trim(),
    description: description?.trim() || `AI Content Studio textbook — ${subject}`,
    type: 'TextBook',
    board: board?.trim() || AI_STUDIO_DEFAULT_BOARD,
    subject: subjectDoc._id,
    classNumber: String(classNumber).trim(),
    topic: topic?.trim() || '',
    date: new Date(),
    fileUrl,
    thumbnailUrl: thumbnailUrl || undefined,
    isExclusive: true,
    createdBy: 'super-admin',
    contentChannel: 'curriculum',
    ...mongoActorFields(userId),
  });

  const book = await ingestContentAsBook(content._id, userId, {
    extractedText: extracted.text,
    extractedTextLength: extracted.text.length,
    requiresOcr: extracted.requiresOcr,
    mimeType: extracted.mimeType || mimeType,
    originalFileName: originalName,
  });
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

export async function ingestContentAsBook(contentId, userId, preExtracted = null) {
  const content = await Content.findById(contentId).lean();
  if (!content) throw new Error('Content not found');
  if (!content.fileUrl) throw new Error('Content has no PDF file');

  const meta = await resolveContentCatalogMeta(content);

  let book = await BookKnowledgeBase.findOne({ contentId });
  if (!book) {
    book = await BookKnowledgeBase.create({
      contentId,
      title: meta.title,
      board: meta.board || content.board || '',
      productCode: content.productCode || '',
      subject: meta.subject,
      classNumber: meta.classNumber,
      coverImageUrl: content.thumbnailUrl || '',
      fileUrl: content.fileUrl,
      status: 'processing',
      pipeline: initPipeline(),
      ...mongoActorFields(userId),
      extractedText: preExtracted?.extractedText?.slice(0, 500000) || '',
      extractedTextLength: preExtracted?.extractedTextLength || 0,
      requiresOcr: preExtracted?.requiresOcr || false,
      mimeType: preExtracted?.mimeType || '',
      originalFileName: preExtracted?.originalFileName || path.basename(content.fileUrl || '') || '',
    });
  } else {
    book.title = meta.title;
    book.subject = meta.subject;
    book.classNumber = meta.classNumber;
    book.board = meta.board || book.board || content.board || '';
    book.fileUrl = content.fileUrl || book.fileUrl;
    book.coverImageUrl = content.thumbnailUrl || book.coverImageUrl;
    book.status = 'processing';
    book.pipeline = initPipeline();
    book.errorMessage = '';
    if (preExtracted?.extractedText) {
      book.extractedText = preExtracted.extractedText.slice(0, 500000);
      book.extractedTextLength = preExtracted.extractedTextLength || 0;
      book.requiresOcr = preExtracted.requiresOcr || false;
    }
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

    let text = book.extractedText || '';
    let pages = book.pageCount || 0;

    if (!text || text.length < 80) {
      const { buffer, mimeType } = await loadBookFileBuffer(book);
      book.storageBytes = buffer.length;
      const extracted = await extractTextFromUpload(
        buffer,
        mimeType || book.mimeType || 'application/pdf',
        book.originalFileName,
      );
      text = extracted.text;
      pages = extracted.pages || pages;
      book.extractedText = text.slice(0, 500000);
      book.extractedTextLength = text.length;
      book.requiresOcr = extracted.requiresOcr;
      if (extracted.requiresOcr) {
        book.status = 'needs_ocr';
        book.errorMessage = 'Text extraction yielded too little content. Enable OCR or upload a text-based PDF.';
        await book.save();
        return;
      }
    }

    book.pageCount = pages;
    await updateStage(book, 'upload', { status: 'done', progress: 100, completedAt: new Date() });

    await updateStage(book, 'ocr', { status: 'active', progress: 20, startedAt: new Date(), message: 'Extracting text…' });
    await updateStage(book, 'ocr', { status: 'done', progress: 100, completedAt: new Date() });

    await updateStage(book, 'chunking', { status: 'active', progress: 10, startedAt: new Date() });
    const chapters = splitIntoChapters(text);
    book.chapters = chapters.map((ch, idx) => ({
      title: ch.title,
      topic: '',
      subtopic: '',
      startOffset: idx,
      endOffset: idx + 1,
      wordCount: ch.wordCount,
    }));

    let allChunkDefs = [];
    let chunkIndex = 0;
    for (const ch of chapters) {
      const defs = chunkChapterText(ch.text, { title: ch.title }, chunkIndex);
      allChunkDefs = allChunkDefs.concat(defs);
      chunkIndex = allChunkDefs.length;
    }
    if (!allChunkDefs.length) {
      const legacy = chunkText(text);
      allChunkDefs = legacy.map((t, i) => ({
        chunkIndex: i,
        chapter: 'Full Book',
        content: t,
        wordCount: t.split(/\s+/).filter(Boolean).length,
        tokenCount: Math.ceil(t.length / 4),
      }));
    }

    book.chunkCount = allChunkDefs.length;
    book.tokenEstimate = Math.ceil(text.length / 4);
    await updateStage(book, 'chunking', { status: 'done', progress: 100, completedAt: new Date() });

    await updateStage(book, 'embeddings', { status: 'active', progress: 0, startedAt: new Date() });
    const docs = [];
    for (let i = 0; i < allChunkDefs.length; i++) {
      const def = allChunkDefs[i];
      let embedding = [];
      let embeddingModel = 'local-hash-256';
      try {
        const emb = await generateEmbedding(def.content);
        embedding = emb.embedding;
        embeddingModel = emb.embeddingModel;
      } catch {
        /* store without embedding */
      }
      docs.push({
        bookId: book._id,
        contentId: book.contentId,
        chunkIndex: def.chunkIndex,
        text: def.content,
        chapter: def.chapter || '',
        topic: def.topic || '',
        subtopic: def.subtopic || '',
        wordCount: def.wordCount || 0,
        tokenCount: def.tokenCount || Math.ceil(def.content.length / 4),
        embedding,
        embeddingModel,
        board: book.board || '',
        classNumber: book.classNumber || '',
        subject: book.subject || '',
      });
      const pct = Math.round(((i + 1) / Math.max(allChunkDefs.length, 1)) * 100);
      await updateStage(book, 'embeddings', { progress: pct, message: `Embedding chunk ${i + 1}/${allChunkDefs.length}` });
    }
    if (docs.length) await BookChunk.insertMany(docs);

    await updateStage(book, 'embeddings', { status: 'done', progress: 100, completedAt: new Date() });
    await updateStage(book, 'indexed', { status: 'done', progress: 100, completedAt: new Date(), startedAt: new Date() });
    await updateStage(book, 'ready', { status: 'done', progress: 100, completedAt: new Date(), startedAt: new Date() });

    book.status = 'ready';
    book.embeddingsCreated = true;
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
