import {
  deleteDailyDoseEntry,
  getDailyDoseEntry,
  getTodayDailyDose,
  importDailyDoseCsv,
  listDailyDoseEntries,
  normalizePublishDate,
  upsertDailyDoseEntry,
} from '../services/dailyDoseService.js';
import {
  QUESTION_CSV_TEMPLATE,
  WORD_CSV_TEMPLATE,
} from '../services/dailyDoseCsvImport.js';

export async function listDailyDoseHandler(req, res) {
  try {
    const data = await listDailyDoseEntries({
      type: req.query.type,
      from: normalizePublishDate(req.query.from),
      to: normalizePublishDate(req.query.to),
      limit: req.query.limit,
    });
    return res.json({ success: true, data });
  } catch (error) {
    console.error('List daily dose error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load daily dose entries' });
  }
}

export async function getDailyDoseHandler(req, res) {
  try {
    const data = await getDailyDoseEntry(req.params.id);
    if (!data) return res.status(404).json({ success: false, message: 'Entry not found' });
    return res.json({ success: true, data });
  } catch (error) {
    console.error('Get daily dose error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load entry' });
  }
}

export async function upsertDailyDoseHandler(req, res) {
  try {
    const data = await upsertDailyDoseEntry(req.body, req.user?._id);
    return res.json({ success: true, data });
  } catch (error) {
    console.error('Upsert daily dose error:', error);
    const message = error instanceof Error ? error.message : 'Failed to save daily dose entry';
    const status = /publish date|15 days|required|open day/i.test(message) ? 400 : 500;
    return res.status(status).json({ success: false, message });
  }
}

export async function deleteDailyDoseHandler(req, res) {
  try {
    const data = await deleteDailyDoseEntry(req.params.id);
    if (!data) return res.status(404).json({ success: false, message: 'Entry not found' });
    return res.json({ success: true, data });
  } catch (error) {
    console.error('Delete daily dose error:', error);
    return res.status(500).json({ success: false, message: 'Failed to delete entry' });
  }
}

export async function getTodayDailyDoseHandler(req, res) {
  try {
    const reveal = String(req.query.reveal || '') === '1';
    const type = req.query.type === 'word' || req.query.type === 'question' ? req.query.type : undefined;
    const data = await getTodayDailyDose({
      includeAnswers: reveal,
      type,
    });
    return res.json({ success: true, data });
  } catch (error) {
    console.error('Today daily dose error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load daily dose' });
  }
}

export async function downloadDailyDoseCsvTemplateHandler(req, res) {
  try {
    const type = req.query.type === 'question' ? 'question' : 'word';
    const csv = type === 'question' ? QUESTION_CSV_TEMPLATE : WORD_CSV_TEMPLATE;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="daily-dose-${type}-template.csv"`,
    );
    return res.send(csv);
  } catch (error) {
    console.error('Daily dose CSV template error:', error);
    return res.status(500).json({ success: false, message: 'Failed to download template' });
  }
}

export async function uploadDailyDoseCsvHandler(req, res) {
  try {
    if (!req.file?.buffer) {
      return res.status(400).json({ success: false, message: 'CSV file is required' });
    }
    const type = req.query.type === 'question' ? 'question' : 'word';
    const data = await importDailyDoseCsv({
      type,
      buffer: req.file.buffer,
      originalName: req.file.originalname || 'upload.csv',
      userId: req.user?._id,
    });
    return res.json({
      success: true,
      data,
      message: `Scheduled ${data.length} ${type === 'question' ? 'question' : 'word'}${data.length === 1 ? '' : 's'}. Each one publishes automatically on its date.`,
    });
  } catch (error) {
    console.error('Daily dose CSV upload error:', error);
    return res.status(400).json({
      success: false,
      message: error instanceof Error ? error.message : 'Failed to import CSV',
    });
  }
}
