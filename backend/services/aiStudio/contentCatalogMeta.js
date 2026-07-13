import mongoose from 'mongoose';
import Subject from '../../models/Subject.js';
import { subjectDisplayName } from '../../utils/subjectDelete.js';

const WEAK_TITLES = new Set(['n', 'text', 'pdf', 'untitled', 'file', 'new', 'doc', 'test']);

export function classNumberFromSubjectName(name) {
  const base = subjectDisplayName(name);
  const match = base.match(/_(\d+)$/);
  return match ? match[1] : '';
}

export function plainSubjectName(name) {
  const base = subjectDisplayName(name);
  const match = base.match(/^(.+?)_\d+$/);
  return match ? match[1] : base;
}

export function isWeakContentTitle(title) {
  const t = String(title || '').trim();
  if (!t) return true;
  if (t.length <= 2) return true;
  return WEAK_TITLES.has(t.toLowerCase());
}

export function titleFromFileUrl(fileUrl) {
  const raw = String(fileUrl || '').trim();
  if (!raw) return '';
  const segment = raw.split('/').pop()?.split('?')[0] || '';
  const decoded = decodeURIComponent(segment);
  const withoutExt = decoded.replace(/\.(pdf|docx?|txt)$/i, '');
  const cleaned = withoutExt.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned || isWeakContentTitle(cleaned)) return '';
  return cleaned
    .split(' ')
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : ''))
    .join(' ');
}

export function inferSubjectFromContentRow(row) {
  const text = `${row.title || ''} ${row.description || ''} ${row.topic || ''} ${row.chapter || ''}`.toLowerCase();
  if (/ganita|mathematics|maths|\bmath\b/.test(text)) return 'Mathematics';
  if (/science|curiosity|physics|chemistry|biology/.test(text)) return 'Science';
  if (/english/.test(text)) return 'English';
  if (/social|history|geography/.test(text)) return 'Social Studies';
  if (/hindi/.test(text)) return 'Hindi';
  if (/telugu/.test(text)) return 'Telugu';
  return '';
}

export function resolveContentTitle(row) {
  const chapter = String(row.chapter || '').trim();
  const topic = String(row.topic || '').trim();
  const title = String(row.title || '').trim();
  const description = String(row.description || '').trim();
  const fromFile = titleFromFileUrl(row.fileUrl);

  if (!isWeakContentTitle(title)) return title;
  if (chapter && !isWeakContentTitle(chapter)) return chapter;
  if (topic && !isWeakContentTitle(topic)) return topic;
  if (description && !isWeakContentTitle(description)) return description;
  if (fromFile) return fromFile;
  return title || chapter || topic || fromFile || 'Untitled PDF';
}

export function resolveContentCatalogMetaSync(row, subjectDoc = null) {
  const rawSubjectName = subjectDoc?.name ? subjectDisplayName(subjectDoc.name) : '';
  const subjectName =
    plainSubjectName(rawSubjectName) ||
    (row.subject && typeof row.subject === 'object' && row.subject.name
      ? plainSubjectName(subjectDisplayName(row.subject.name))
      : '') ||
    inferSubjectFromContentRow(row) ||
    'General';

  const classNumber =
    (row.classNumber != null && String(row.classNumber).trim() !== ''
      ? String(row.classNumber).trim()
      : '') ||
    (subjectDoc?.classNumber != null && String(subjectDoc.classNumber).trim() !== ''
      ? String(subjectDoc.classNumber).trim()
      : '') ||
    (row.subject && typeof row.subject === 'object' && row.subject.classNumber
      ? String(row.subject.classNumber).trim()
      : '') ||
    classNumberFromSubjectName(rawSubjectName) ||
    classNumberFromSubjectName(
      row.subject && typeof row.subject === 'object' ? row.subject.name || '' : '',
    ) ||
    '';

  return {
    title: resolveContentTitle(row),
    subject: subjectName,
    classNumber,
    board: row.board || subjectDoc?.board || '',
    topic: String(row.topic || '').trim(),
    chapter: String(row.chapter || '').trim(),
    fileUrl: row.fileUrl || '',
  };
}

export async function resolveContentCatalogMeta(content) {
  const row = typeof content?.toObject === 'function' ? content.toObject() : { ...content };
  let subjectDoc = null;
  const subjectRef = row.subject;
  if (subjectRef) {
    const sid = String(subjectRef._id || subjectRef);
    if (mongoose.Types.ObjectId.isValid(sid)) {
      subjectDoc = await Subject.findById(sid).select('name classNumber board').lean();
    }
  }
  return resolveContentCatalogMetaSync(row, subjectDoc);
}
