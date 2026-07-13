import express from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  getAiStudioDashboard,
  getAiStudioMeta,
  listBooks,
  getBook,
  ingestBook,
  uploadTextbook,
  getTools,
  postEstimate,
  postGenerate,
  getJob,
  getRecords,
  getRecord,
  removeRecord,
  duplicateRecordHandler,
  regenerateRecordHandler,
  patchRecordPdfMeta,
  getSettings,
  saveSettingsKey,
  testSettingsKey,
  getProviders,
  getPrompts,
  getPrompt,
  putPrompt,
  postPromptRollback,
  reindexBookHandler,
  deleteBookHandler,
  getBookChaptersHandler,
  getBookTextHandler,
  getBookChunksHandler,
  getGeneratorTools,
  listGeneratorBooks,
  postGenerateBatch,
  getBatchJob,
  postReleaseLock,
} from '../controllers/aiContentStudioController.js';

const router = express.Router();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadDir = path.join(__dirname, '../uploads/ai-studio');

const textbookStorage = multer.diskStorage({
  destination(_req, _file, cb) {
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename(_req, file, cb) {
    const ext = path.extname(file.originalname || '') || (file.fieldname === 'pdf' ? '.pdf' : '.jpg');
    cb(null, `textbook-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`);
  },
});

const textbookUpload = multer({
  storage: textbookStorage,
  limits: { fileSize: 80 * 1024 * 1024 },
  fileFilter(_req, file, cb) {
    if (file.fieldname === 'pdf' || file.fieldname === 'file') {
      const okType =
        file.mimetype === 'application/pdf' ||
        file.mimetype === 'text/plain' ||
        file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
        /\.(pdf|txt|docx)$/i.test(file.originalname || '');
      return cb(okType ? null : new Error('Only PDF, DOCX, and TXT files are allowed'), okType);
    }
    if (file.fieldname === 'cover') {
      const ok = (file.mimetype || '').startsWith('image/');
      return cb(ok ? null : new Error('Cover must be an image'), ok);
    }
    cb(null, true);
  },
});

router.get('/dashboard', getAiStudioDashboard);
router.get('/meta', getAiStudioMeta);
router.get('/tools', getTools);

router.get('/books', listBooks);
router.post(
  '/books/upload',
  (req, res, next) => {
    textbookUpload.fields([
      { name: 'pdf', maxCount: 1 },
      { name: 'file', maxCount: 1 },
      { name: 'cover', maxCount: 1 },
    ])(req, res, (err) => {
      if (err) return res.status(400).json({ success: false, message: err.message || 'Upload error' });
      next();
    });
  },
  uploadTextbook,
);
router.get('/books/:id', getBook);
router.get('/books/:id/chapters', getBookChaptersHandler);
router.get('/books/:id/text', getBookTextHandler);
router.get('/books/:id/chunks', getBookChunksHandler);
router.post('/books/:id/reindex', reindexBookHandler);
router.delete('/books/:id', deleteBookHandler);
router.post('/books/ingest', ingestBook);

router.get('/generator/tools', getGeneratorTools);
router.get('/generator/books', listGeneratorBooks);
router.post('/generate-batch', postGenerateBatch);
router.get('/batch-jobs/:jobId', getBatchJob);
router.post('/release-lock', postReleaseLock);

router.post('/estimate', postEstimate);
router.post('/generate', postGenerate);
router.get('/jobs/:id', getJob);

router.get('/records', getRecords);
router.get('/records/:id', getRecord);
router.delete('/records/:id', removeRecord);
router.post('/records/:id/duplicate', duplicateRecordHandler);
router.post('/records/:id/regenerate', regenerateRecordHandler);
router.patch('/records/:id/pdf-metadata', patchRecordPdfMeta);

router.get('/settings', getSettings);
router.post('/settings/keys', saveSettingsKey);
router.post('/settings/test', testSettingsKey);
router.get('/settings/providers', getProviders);

router.get('/prompts', getPrompts);
router.get('/prompts/:tool', getPrompt);
router.put('/prompts/:tool', putPrompt);
router.post('/prompts/:tool/rollback', postPromptRollback);

export default router;
