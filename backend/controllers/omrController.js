import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import OmrAssessment from '../models/OmrAssessment.js';
import OmrSheetResult from '../models/OmrSheetResult.js';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import {
  buildQuestionsFromKey,
  gradeOmrAnswers,
  normalizeOmrAnswerList,
  parseAnswerKeyCsv,
} from '../services/omrService.js';
import { getTeacherProductAssignments } from '../services/teacherProductScope.js';
import { toPublicMediaUrl } from '../utils/mediaUrl.js';
import {
  scanOmrSheet,
  quickCheckOmrSheet,
  peekOmrSheet,
  prepareCameraOmrSheet,
  normalizeProgramLabel,
  normalizeTestNameLabel,
} from '../services/omrScanService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CORRECTED_DIR = path.join(__dirname, '../uploads/omr/corrected');
const RAW_REVIEW_DIR = path.join(__dirname, '../uploads/omr/raw-review');

/**
 * Whether a scan result is worth keeping the raw source photo for —
 * without it, a reported misread can only be re-diagnosed against the
 * already-warped "corrected" image, which is unreliable (re-running
 * localization on an already-canonical-sized image gives misleading
 * results). Only kept for scans that actually look questionable, so this
 * doesn't retain a raw copy of every clean scan.
 */
function scanLooksProblematic(scan, totalQuestions) {
  if (!scan) return true;
  if (!scan.ok) return true;
  if (scan.rollNumberComplete === false) return true;
  if (Array.isArray(scan.multiMarkedQuestions) && scan.multiMarkedQuestions.length > 0) return true;
  if (typeof scan.scanConfidence === 'number' && scan.scanConfidence < 0.75) return true;
  // scanConfidence is an average of per-question decision confidence, which
  // doesn't get pulled down by a bubble that's confidently blank (a hard
  // photo — fold, shadow, blur — reads a missed mark as "clearly nothing
  // here" just as confidently as a genuinely blank one) — so a sheet can
  // score high confidence while a real chunk of it went unread. Only the
  // known real paper length (not the template's max, which is often wider
  // than what was actually printed) makes this check meaningful — without
  // it, a short paper's trailing blank rows would falsely look problematic.
  const n = Number(totalQuestions) || 0;
  if (n > 0 && typeof scan.answeredCount === 'number') {
    const unclear = n - scan.answeredCount;
    if (unclear >= 5 && unclear / n >= 0.15) return true;
  }
  return false;
}

/** Best-effort: move the raw upload into the review folder instead of
 * deleting it. Falls back to copy+unlink if rename fails (e.g. cross-device). */
function keepRawForReview(srcPath) {
  fs.mkdir(RAW_REVIEW_DIR, { recursive: true }, (mkdirErr) => {
    if (mkdirErr) {
      fs.unlink(srcPath, () => {});
      return;
    }
    const destPath = path.join(
      RAW_REVIEW_DIR,
      `review-${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(srcPath) || '.jpg'}`,
    );
    fs.rename(srcPath, destPath, (renameErr) => {
      if (!renameErr) return;
      fs.copyFile(srcPath, destPath, () => {
        fs.unlink(srcPath, () => {});
      });
    });
  });
}

function oid(id) {
  try {
    return new mongoose.Types.ObjectId(String(id));
  } catch {
    return null;
  }
}

function publicUrl(_req, stored) {
  if (!stored) return stored;
  if (/^https?:\/\//i.test(stored)) return stored;
  return toPublicMediaUrl(stored) || stored;
}

/** Phone clients need an absolute LAN URL — relative /uploads/... won't load. */
function absoluteUploadUrl(req, stored) {
  const rel = publicUrl(req, stored);
  if (!rel) return rel;
  if (/^https?:\/\//i.test(rel)) return rel;
  const host = String(req.get?.('x-forwarded-host') || req.get?.('host') || '').split(',')[0].trim();
  const proto = String(req.get?.('x-forwarded-proto') || req.protocol || 'http')
    .split(',')[0]
    .trim();
  if (!host) return rel;
  const pathPart = rel.startsWith('/') ? rel : `/${rel}`;
  return `${proto}://${host}${pathPart}`;
}

function serializeAssessment(doc, req) {
  const a = doc.toObject ? doc.toObject() : doc;
  return {
    ...a,
    id: String(a._id),
    questionPaperUrl: publicUrl(req, a.questionPaperUrl),
    questionPaperImages: (a.questionPaperImages || []).map((u) => publicUrl(req, u)),
  };
}

function serializeSheet(doc, req) {
  const s = doc.toObject ? doc.toObject() : doc;
  const answers =
    s.answers instanceof Map
      ? Object.fromEntries([...s.answers.entries()].map(([k, v]) => [k, v]))
      : s.answers || {};
  return {
    ...s,
    id: String(s._id),
    assessmentId: String(s.assessmentId),
    imageUrl: publicUrl(req, s.imageUrl),
    correctedImageUrl: publicUrl(req, s.correctedImageUrl),
    answers,
  };
}

function parseQuestionsBody(body, totalQuestions) {
  if (Array.isArray(body?.questions) && body.questions.length) {
    return body.questions
      .map((q) => ({
        number: Number(q.number),
        subject: q.subject != null ? String(q.subject).trim() || undefined : undefined,
        correctAnswers: normalizeOmrAnswerList(q.correctAnswers ?? q.answer ?? q.correct),
        marks: Number(q.marks) >= 0 ? Number(q.marks) : 1,
        negativeMarks: Number(q.negativeMarks) >= 0 ? Number(q.negativeMarks) : 0,
      }))
      .filter((q) => Number.isFinite(q.number) && q.number >= 1 && q.correctAnswers.length)
      .sort((a, b) => a.number - b.number);
  }
  if (body?.answerKeyText) {
    return buildQuestionsFromKey(parseAnswerKeyCsv(body.answerKeyText), totalQuestions);
  }
  if (Array.isArray(body?.answerKey)) {
    const rows = body.answerKey
      .map((row) => {
        if (Array.isArray(row) && row.length >= 2) {
          return {
            number: Number(row[0]),
            correctAnswers: normalizeOmrAnswerList(row[1]),
            marks: row[2] != null ? Number(row[2]) : 1,
            negativeMarks: row[3] != null ? Number(row[3]) : 0,
          };
        }
        return {
          number: Number(row.number ?? row.q),
          correctAnswers: normalizeOmrAnswerList(row.answer ?? row.correctAnswers),
          marks: row.marks != null ? Number(row.marks) : 1,
          negativeMarks: row.negativeMarks != null ? Number(row.negativeMarks) : 0,
        };
      })
      .filter((r) => Number.isFinite(r.number) && r.correctAnswers.length);
    return buildQuestionsFromKey(rows, totalQuestions);
  }
  return [];
}

async function recomputeRanks(assessmentId) {
  const sheets = await OmrSheetResult.find({
    assessmentId,
    status: { $in: ['processed', 'manual'] },
  })
    .select('_id schoolAdminId classNumber section percentage marksObtained createdAt')
    .lean();

  const bySchool = new Map();
  for (const row of sheets) {
    const key = String(row.schoolAdminId);
    if (!bySchool.has(key)) bySchool.set(key, []);
    bySchool.get(key).push(row);
  }

  const ops = [];
  for (const list of bySchool.values()) {
    const schoolSorted = [...list].sort(
      (a, b) => (b.percentage || 0) - (a.percentage || 0) || (b.marksObtained || 0) - (a.marksObtained || 0),
    );
    schoolSorted.forEach((row, idx) => {
      ops.push({
        updateOne: {
          filter: { _id: row._id },
          update: { $set: { rankSchool: idx + 1 } },
        },
      });
    });

    const byClass = new Map();
    for (const row of list) {
      const ck = String(row.classNumber || '');
      if (!byClass.has(ck)) byClass.set(ck, []);
      byClass.get(ck).push(row);
    }
    for (const classList of byClass.values()) {
      const sorted = [...classList].sort(
        (a, b) => (b.percentage || 0) - (a.percentage || 0) || (b.marksObtained || 0) - (a.marksObtained || 0),
      );
      sorted.forEach((row, idx) => {
        ops.push({
          updateOne: {
            filter: { _id: row._id },
            update: { $set: { rankClass: idx + 1 } },
          },
        });
      });

      const bySection = new Map();
      for (const row of classList) {
        const sk = String(row.section || '');
        if (!bySection.has(sk)) bySection.set(sk, []);
        bySection.get(sk).push(row);
      }
      for (const sectionList of bySection.values()) {
        const sSorted = [...sectionList].sort(
          (a, b) =>
            (b.percentage || 0) - (a.percentage || 0) || (b.marksObtained || 0) - (a.marksObtained || 0),
        );
        sSorted.forEach((row, idx) => {
          ops.push({
            updateOne: {
              filter: { _id: row._id },
              update: { $set: { rankSection: idx + 1 } },
            },
          });
        });
      }
    }
  }

  if (ops.length) await OmrSheetResult.bulkWrite(ops, { ordered: false });
}

function applyGradeToSheet(sheet, assessment, answersObj) {
  const graded = gradeOmrAnswers(assessment, answersObj);
  sheet.answers = answersObj;
  sheet.marksObtained = graded.marksObtained;
  sheet.totalMarks = graded.totalMarks;
  sheet.correctCount = graded.correctCount;
  sheet.wrongCount = graded.wrongCount;
  sheet.skippedCount = graded.skippedCount;
  sheet.percentage = graded.percentage;
  sheet.status = 'processed';
  sheet.processedAt = new Date();
  sheet.processError = undefined;
  return graded;
}

// ─── Super Admin ─────────────────────────────────────────────────────────────

export async function createOmrAssessment(req, res) {
  try {
    const body = req.body || {};
    const name = String(body.name || '').trim();
    const productCode = String(body.productCode || '').trim().toUpperCase();
    const classNumber = String(body.classNumber || '').trim();
    const subject = String(body.subject || '').trim();
    const totalQuestions = Number(body.totalQuestions);
    const totalMarks = Number(body.totalMarks);

    if (!name || !productCode || !classNumber || !subject) {
      return res.status(400).json({ message: 'name, productCode, classNumber and subject are required' });
    }
    if (!Number.isFinite(totalQuestions) || totalQuestions < 1) {
      return res.status(400).json({ message: 'totalQuestions must be >= 1' });
    }
    if (!Number.isFinite(totalMarks) || totalMarks < 0) {
      return res.status(400).json({ message: 'totalMarks is required' });
    }

    let questions = parseQuestionsBody(body, totalQuestions);
    if (!questions.length) {
      questions = Array.from({ length: totalQuestions }, (_, i) => ({
        number: i + 1,
        correctAnswers: ['A'],
        marks: totalMarks / totalQuestions,
        negativeMarks: 0,
      }));
    }

    const targetSchoolAdminIds = Array.isArray(body.targetSchoolAdminIds)
      ? body.targetSchoolAdminIds.map(oid).filter(Boolean)
      : [];
    const sections = Array.isArray(body.sections)
      ? body.sections.map((s) => String(s).trim().toUpperCase()).filter(Boolean)
      : [];

    const publish = Boolean(body.publish);
    if (publish && !targetSchoolAdminIds.length) {
      return res.status(400).json({
        message: 'Select at least one school before publishing so teachers can see this assessment',
      });
    }

    const doc = await OmrAssessment.create({
      name,
      productCode,
      productName: String(body.productName || '').trim() || undefined,
      classNumber,
      subject,
      examName: String(body.examName || '').trim() || undefined,
      program: normalizeProgramLabel(body.program) || undefined,
      testName: normalizeTestNameLabel(body.testName) || undefined,
      stream: String(body.stream || '').trim().toUpperCase() || undefined,
      examDate: body.examDate ? new Date(body.examDate) : undefined,
      durationMinutes: Number(body.durationMinutes) || 30,
      totalQuestions,
      totalMarks,
      questions,
      targetSchoolAdminIds,
      sections,
      status: publish ? 'published' : 'draft',
      publishedAt: publish ? new Date() : undefined,
      instructions: String(body.instructions || '').trim() || undefined,
      createdBy: req.user.id || req.user._id,
    });

    return res.status(201).json({ data: serializeAssessment(doc, req) });
  } catch (err) {
    console.error('createOmrAssessment', err);
    return res.status(500).json({ message: err.message || 'Failed to create OMR assessment' });
  }
}

export async function listOmrAssessments(req, res) {
  try {
    const filter = {};
    if (req.query.productCode) filter.productCode = String(req.query.productCode).toUpperCase();
    if (req.query.classNumber) filter.classNumber = String(req.query.classNumber);
    if (req.query.status) filter.status = String(req.query.status);
    if (req.query.schoolAdminId) {
      const id = oid(req.query.schoolAdminId);
      if (id) filter.targetSchoolAdminIds = id;
    }

    const rows = await OmrAssessment.find(filter).sort({ updatedAt: -1 }).limit(500).lean();
    return res.json({ data: rows.map((r) => serializeAssessment(r, req)) });
  } catch (err) {
    console.error('listOmrAssessments', err);
    return res.status(500).json({ message: 'Failed to list OMR assessments' });
  }
}

export async function getOmrAssessment(req, res) {
  try {
    const doc = await OmrAssessment.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Assessment not found' });
    return res.json({ data: serializeAssessment(doc, req) });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to load assessment' });
  }
}

export async function updateOmrAssessment(req, res) {
  try {
    const doc = await OmrAssessment.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Assessment not found' });
    const body = req.body || {};

    if (body.name != null) doc.name = String(body.name).trim();
    if (body.productCode != null) doc.productCode = String(body.productCode).trim().toUpperCase();
    if (body.productName != null) doc.productName = String(body.productName).trim();
    if (body.classNumber != null) doc.classNumber = String(body.classNumber).trim();
    if (body.subject != null) doc.subject = String(body.subject).trim();
    if (body.examName != null) doc.examName = String(body.examName).trim() || undefined;
    if (body.program != null) doc.program = normalizeProgramLabel(body.program) || undefined;
    if (body.testName != null) doc.testName = normalizeTestNameLabel(body.testName) || undefined;
    if (body.stream != null) doc.stream = String(body.stream).trim().toUpperCase() || undefined;
    if (body.examDate != null) doc.examDate = body.examDate ? new Date(body.examDate) : undefined;
    if (body.durationMinutes != null) doc.durationMinutes = Number(body.durationMinutes) || doc.durationMinutes;
    if (body.totalQuestions != null) doc.totalQuestions = Number(body.totalQuestions) || doc.totalQuestions;
    if (body.totalMarks != null) doc.totalMarks = Number(body.totalMarks);
    if (body.instructions != null) doc.instructions = String(body.instructions).trim();
    if (Array.isArray(body.targetSchoolAdminIds)) {
      doc.targetSchoolAdminIds = body.targetSchoolAdminIds.map(oid).filter(Boolean);
    }
    if (Array.isArray(body.sections)) {
      doc.sections = body.sections.map((s) => String(s).trim().toUpperCase()).filter(Boolean);
    }

    const questions = parseQuestionsBody(body, doc.totalQuestions);
    if (questions.length) {
      doc.questions = questions;
      doc.totalQuestions = Math.max(doc.totalQuestions, questions.length);
    }

    const willPublish = body.status === 'published' || body.publish === true;
    if (willPublish && !(doc.targetSchoolAdminIds || []).length) {
      return res.status(400).json({
        message: 'Select at least one school before publishing so teachers can see this assessment',
      });
    }

    if (willPublish) {
      doc.status = 'published';
      doc.publishedAt = doc.publishedAt || new Date();
    } else if (body.status === 'draft' || body.status === 'closed') {
      doc.status = body.status;
    }

    await doc.save();
    return res.json({ data: serializeAssessment(doc, req) });
  } catch (err) {
    console.error('updateOmrAssessment', err);
    return res.status(500).json({ message: err.message || 'Failed to update assessment' });
  }
}

export async function deleteOmrAssessment(req, res) {
  try {
    const doc = await OmrAssessment.findByIdAndDelete(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Assessment not found' });
    await OmrSheetResult.deleteMany({ assessmentId: doc._id });
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to delete assessment' });
  }
}

export async function uploadOmrQuestionPaper(req, res) {
  try {
    const doc = await OmrAssessment.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Assessment not found' });
    if (!req.file) return res.status(400).json({ message: 'file is required' });

    const rel = `/uploads/omr/${req.file.filename}`;
    const isPdf = /\.pdf$/i.test(req.file.originalname || '') || req.file.mimetype === 'application/pdf';
    if (isPdf) {
      doc.questionPaperUrl = rel;
      doc.questionPaperType = 'pdf';
    } else {
      doc.questionPaperType = 'images';
      doc.questionPaperImages = [...(doc.questionPaperImages || []), rel];
    }
    await doc.save();
    return res.json({ data: serializeAssessment(doc, req) });
  } catch (err) {
    console.error('uploadOmrQuestionPaper', err);
    return res.status(500).json({ message: 'Failed to upload question paper' });
  }
}

export async function importOmrAnswerKey(req, res) {
  try {
    const doc = await OmrAssessment.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Assessment not found' });

    let text = '';
    if (req.file?.buffer) text = req.file.buffer.toString('utf8');
    else if (req.body?.answerKeyText) text = String(req.body.answerKeyText);
    else return res.status(400).json({ message: 'CSV file or answerKeyText required' });

    const rows = parseAnswerKeyCsv(text);
    if (!rows.length) return res.status(400).json({ message: 'No valid answer rows found' });

    doc.questions = buildQuestionsFromKey(rows, doc.totalQuestions || rows.length);
    doc.totalQuestions = Math.max(doc.totalQuestions || 0, doc.questions.length);
    if (!doc.totalMarks) {
      doc.totalMarks = doc.questions.reduce((s, q) => s + (Number(q.marks) || 0), 0);
    }
    await doc.save();
    return res.json({ data: serializeAssessment(doc, req) });
  } catch (err) {
    console.error('importOmrAnswerKey', err);
    return res.status(500).json({ message: 'Failed to import answer key' });
  }
}

export async function listOmrResults(req, res) {
  try {
    const assessmentId = oid(req.params.id || req.query.assessmentId);
    if (!assessmentId) return res.status(400).json({ message: 'assessmentId required' });

    const filter = { assessmentId };
    if (req.query.schoolAdminId) {
      const sid = oid(req.query.schoolAdminId);
      if (sid) filter.schoolAdminId = sid;
    }
    if (req.query.classNumber) filter.classNumber = String(req.query.classNumber);
    if (req.query.section) filter.section = String(req.query.section).toUpperCase();

    const rows = await OmrSheetResult.find(filter).sort({ percentage: -1, createdAt: -1 }).limit(2000);
    return res.json({ data: rows.map((r) => serializeSheet(r, req)) });
  } catch (err) {
    console.error('listOmrResults', err);
    return res.status(500).json({ message: 'Failed to list results' });
  }
}

export async function getOmrAnalytics(req, res) {
  try {
    const assessmentId = oid(req.params.id);
    if (!assessmentId) return res.status(400).json({ message: 'id required' });
    const assessment = await OmrAssessment.findById(assessmentId).lean();
    if (!assessment) return res.status(404).json({ message: 'Assessment not found' });

    const rows = await OmrSheetResult.find({
      assessmentId,
      status: { $in: ['processed', 'manual'] },
    }).lean();

    const bySchool = {};
    const byClass = {};
    const bySection = {};
    for (const r of rows) {
      const sk = String(r.schoolAdminId);
      bySchool[sk] = bySchool[sk] || { count: 0, avg: 0, sum: 0 };
      bySchool[sk].count += 1;
      bySchool[sk].sum += r.percentage || 0;

      const ck = String(r.classNumber || '');
      byClass[ck] = byClass[ck] || { count: 0, sum: 0 };
      byClass[ck].count += 1;
      byClass[ck].sum += r.percentage || 0;

      const sec = `${ck}:${String(r.section || '')}`;
      bySection[sec] = bySection[sec] || { count: 0, sum: 0, classNumber: ck, section: r.section };
      bySection[sec].count += 1;
      bySection[sec].sum += r.percentage || 0;
    }

    const avg = (bucket) =>
      Object.entries(bucket).map(([key, v]) => ({
        key,
        count: v.count,
        averagePercentage: v.count ? Math.round((v.sum / v.count) * 10) / 10 : 0,
        classNumber: v.classNumber,
        section: v.section,
      }));

    return res.json({
      data: {
        assessment: serializeAssessment(assessment, req),
        totalSheets: rows.length,
        averagePercentage: rows.length
          ? Math.round((rows.reduce((s, r) => s + (r.percentage || 0), 0) / rows.length) * 10) / 10
          : 0,
        bySchool: avg(bySchool),
        byClass: avg(byClass),
        bySection: avg(bySection),
      },
    });
  } catch (err) {
    console.error('getOmrAnalytics', err);
    return res.status(500).json({ message: 'Failed to load analytics' });
  }
}

// ─── Teacher / Admin scoped lists ────────────────────────────────────────────

async function resolveSchoolAdminIdForTeacher(teacherUser) {
  if (teacherUser?.adminId) return oid(teacherUser.adminId);
  if (teacherUser?.schoolAdminId) return oid(teacherUser.schoolAdminId);
  const teacherId = teacherUser?.id || teacherUser?._id || teacherUser?.userId;
  if (!teacherId) return null;
  const teacher = await Teacher.findById(teacherId).select('adminId').lean();
  if (teacher?.adminId) return oid(teacher.adminId);
  const full = await User.findById(teacherId).select('adminId').lean();
  return full?.adminId ? oid(full.adminId) : null;
}

/** Looks up a student within a school by roll number (or username/studentId
 * fallback), for the "Student not found" / roll-number validation step. */
async function findStudentByRollNumber(schoolAdminId, rollNumber) {
  if (!schoolAdminId || !rollNumber) return null;
  return User.findOne({
    role: 'student',
    adminId: schoolAdminId,
    $or: [{ rollNumber }, { username: rollNumber }, { studentId: rollNumber }],
  })
    .select('_id fullName')
    .lean();
}

export async function listTeacherOmrAssessments(req, res) {
  try {
    const teacherId = req.user.id || req.user._id || req.user.userId || req.teacherId;
    const schoolAdminId = await resolveSchoolAdminIdForTeacher(req.user);
    if (!schoolAdminId) {
      return res.json({ data: [] });
    }

    // Teachers live in the Teacher collection (not User).
    const teacherDoc = await Teacher.findById(teacherId)
      .select('productAssignments assignedClassIds adminId')
      .lean();
    const assignments = await getTeacherProductAssignments(teacherDoc || req.user, { strict: true });
    const productCodes = [
      ...new Set((assignments || []).map((a) => String(a.productCode || '').toUpperCase()).filter(Boolean)),
    ];
    const classNumbers = [
      ...new Set(
        (assignments || []).flatMap((a) =>
          (a.classLicenses || []).map((c) => String(c.classNumber || '').trim()).filter(Boolean),
        ),
      ),
    ];

    const { productCodesMatchCatalog } = await import('../utils/productCatalogMatch.js');
    const { expandProductCodesForCatalogLookup } = await import('../services/productLicenseService.js');
    const expandedProductCodes = expandProductCodesForCatalogLookup(productCodes);

    // Published + assigned to this school, OR published with no school list yet
    // (so a paper is visible after Confirm & Save even before schools are picked).
    const rows = await OmrAssessment.find({
      status: 'published',
      $or: [
        { targetSchoolAdminIds: schoolAdminId },
        { targetSchoolAdminIds: { $exists: false } },
        { targetSchoolAdminIds: { $size: 0 } },
      ],
    })
      .sort({ examDate: -1, updatedAt: -1 })
      .lean();

    const queryProduct = req.query.productCode
      ? String(req.query.productCode).trim().toUpperCase()
      : null;
    const queryClass = req.query.classNumber ? String(req.query.classNumber).trim() : null;
    const querySection = req.query.section ? String(req.query.section).trim().toUpperCase() : null;

    const filtered = rows.filter((row) => {
      const rowProduct = String(row.productCode || '').trim().toUpperCase();
      const rowClass = String(row.classNumber || '').trim();

      // Prefer teacher product scope when present; otherwise show school-targeted papers.
      if (productCodes.length) {
        const allowed =
          productCodes.some((code) => productCodesMatchCatalog(code, rowProduct)) ||
          expandedProductCodes.some((code) => String(code).toUpperCase() === rowProduct);
        if (!allowed) return false;
      }

      if (classNumbers.length && rowClass && !classNumbers.includes(rowClass)) {
        return false;
      }

      if (queryProduct) {
        const ok =
          productCodesMatchCatalog(queryProduct, rowProduct) ||
          queryProduct === rowProduct;
        if (!ok) return false;
      }
      if (queryClass && rowClass !== queryClass) return false;
      if (querySection && Array.isArray(row.sections) && row.sections.length) {
        if (!row.sections.map((s) => String(s).toUpperCase()).includes(querySection)) return false;
      }
      return true;
    });

    return res.json({ data: filtered.map((r) => serializeAssessment(r, req)) });
  } catch (err) {
    console.error('listTeacherOmrAssessments', err);
    return res.status(500).json({ message: 'Failed to list assessments' });
  }
}

export async function listAdminOmrAssessments(req, res) {
  try {
    const schoolAdminId = oid(req.user.id || req.user._id);
    const filter = {
      status: { $in: ['published', 'closed'] },
      targetSchoolAdminIds: schoolAdminId,
    };
    if (req.query.productCode) filter.productCode = String(req.query.productCode).toUpperCase();
    if (req.query.classNumber) filter.classNumber = String(req.query.classNumber);
    const rows = await OmrAssessment.find(filter).sort({ examDate: -1, updatedAt: -1 }).lean();
    return res.json({ data: rows.map((r) => serializeAssessment(r, req)) });
  } catch (err) {
    console.error('listAdminOmrAssessments', err);
    return res.status(500).json({ message: 'Failed to list assessments' });
  }
}

export async function listAdminOmrResults(req, res) {
  try {
    const schoolAdminId = oid(req.user.id || req.user._id);
    const assessmentId = oid(req.params.id || req.query.assessmentId);
    if (!assessmentId) return res.status(400).json({ message: 'assessmentId required' });

    const assessment = await OmrAssessment.findById(assessmentId).lean();
    if (
      !assessment ||
      !Array.isArray(assessment.targetSchoolAdminIds) ||
      !assessment.targetSchoolAdminIds.some((id) => String(id) === String(schoolAdminId))
    ) {
      return res.status(404).json({ message: 'Assessment not found' });
    }

    const filter = { assessmentId, schoolAdminId };
    if (req.query.classNumber) filter.classNumber = String(req.query.classNumber);
    if (req.query.section) filter.section = String(req.query.section).toUpperCase();

    const rows = await OmrSheetResult.find(filter).sort({ percentage: -1, createdAt: -1 }).limit(2000);
    return res.json({ data: rows.map((r) => serializeSheet(r, req)) });
  } catch (err) {
    console.error('listAdminOmrResults', err);
    return res.status(500).json({ message: 'Failed to list results' });
  }
}

export async function submitTeacherOmrSheets(req, res) {
  try {
    const assessmentId = oid(req.params.id);
    const assessment = await OmrAssessment.findById(assessmentId);
    if (!assessment || assessment.status !== 'published') {
      return res.status(404).json({ message: 'Published assessment not found' });
    }

    const schoolAdminId = await resolveSchoolAdminIdForTeacher(req.user);
    if (!schoolAdminId) return res.status(403).json({ message: 'School not linked to teacher' });
    if (
      Array.isArray(assessment.targetSchoolAdminIds) &&
      assessment.targetSchoolAdminIds.length &&
      !assessment.targetSchoolAdminIds.some((id) => String(id) === String(schoolAdminId))
    ) {
      return res.status(403).json({ message: 'Assessment not assigned to your school' });
    }

    const files = req.files?.length ? req.files : req.file ? [req.file] : [];
    if (!files.length) return res.status(400).json({ message: 'At least one sheet image is required' });

    const section = String(req.body?.section || '').trim().toUpperCase() || undefined;
    const classNumber = String(req.body?.classNumber || assessment.classNumber).trim();
    const batchId = String(req.body?.batchId || `batch_${Date.now()}`);
    const rollNumbers = (() => {
      try {
        const raw = req.body?.rollNumbers;
        if (!raw) return [];
        return typeof raw === 'string' ? JSON.parse(raw) : raw;
      } catch {
        return [];
      }
    })();
    const answersList = (() => {
      try {
        const raw = req.body?.answersList;
        if (!raw) return [];
        return typeof raw === 'string' ? JSON.parse(raw) : raw;
      } catch {
        return [];
      }
    })();
    const programsList = (() => {
      try {
        const raw = req.body?.programsList;
        if (!raw) return [];
        return typeof raw === 'string' ? JSON.parse(raw) : raw;
      } catch {
        return [];
      }
    })();
    const testNamesList = (() => {
      try {
        const raw = req.body?.testNamesList;
        if (!raw) return [];
        return typeof raw === 'string' ? JSON.parse(raw) : raw;
      } catch {
        return [];
      }
    })();
    const scanMetaList = (() => {
      try {
        const raw = req.body?.scanMetaList;
        if (!raw) return [];
        return typeof raw === 'string' ? JSON.parse(raw) : raw;
      } catch {
        return [];
      }
    })();
    const correctedImageUrls = (() => {
      try {
        const raw = req.body?.correctedImageUrls;
        if (!raw) return [];
        return typeof raw === 'string' ? JSON.parse(raw) : raw;
      } catch {
        return [];
      }
    })();

    const assessmentProgram = normalizeProgramLabel(assessment.program) || assessment.program || null;
    const assessmentTestName = normalizeTestNameLabel(assessment.testName) || assessment.testName || null;

    const created = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const rel = `/uploads/omr/sheets/${file.filename}`;
      const meta = scanMetaList[i] && typeof scanMetaList[i] === 'object' ? scanMetaList[i] : {};
      const scannedProgram = normalizeProgramLabel(programsList[i]) || undefined;
      const scannedTestName = normalizeTestNameLabel(testNamesList[i]) || undefined;

      const sheet = new OmrSheetResult({
        assessmentId: assessment._id,
        schoolAdminId,
        teacherId: oid(req.user.id || req.user._id),
        rollNumber: rollNumbers[i] ? String(rollNumbers[i]).trim() : undefined,
        classNumber,
        section,
        productCode: assessment.productCode,
        imageUrl: rel,
        correctedImageUrl: correctedImageUrls[i] ? String(correctedImageUrls[i]) : undefined,
        batchId,
        status: 'pending',
        totalMarks: assessment.totalMarks,
        scanSource: meta.source === 'scanned' ? 'scanned' : 'manual',
        scannedProgram,
        scannedProgramConfidence: Number.isFinite(Number(meta.programConfidence))
          ? Number(meta.programConfidence)
          : undefined,
        scannedTestName,
        scannedTestNameConfidence: Number.isFinite(Number(meta.testNameConfidence))
          ? Number(meta.testNameConfidence)
          : undefined,
        rollNumberConfidence: Number.isFinite(Number(meta.rollNumberConfidence))
          ? Number(meta.rollNumberConfidence)
          : undefined,
        scanConfidence: Number.isFinite(Number(meta.scanConfidence))
          ? Number(meta.scanConfidence)
          : undefined,
        programMismatch: Boolean(assessmentProgram && scannedProgram && scannedProgram !== assessmentProgram),
        testNameMismatch: Boolean(
          assessmentTestName && scannedTestName && scannedTestName !== assessmentTestName,
        ),
        scanWarnings: Array.isArray(meta.warnings) ? meta.warnings.map(String).slice(0, 30) : [],
      });

      const answersRaw = answersList[i];
      if (answersRaw && typeof answersRaw === 'object') {
        const answersObj = {};
        for (const [k, v] of Object.entries(answersRaw)) {
          answersObj[String(k)] = normalizeOmrAnswerList(v);
        }
        applyGradeToSheet(sheet, assessment, answersObj);
        sheet.status = 'manual';
      }

      // Try match student by roll number within school
      if (sheet.rollNumber) {
        const student = await findStudentByRollNumber(schoolAdminId, sheet.rollNumber);
        sheet.studentFound = Boolean(student);
        if (student) {
          sheet.studentId = student._id;
          sheet.studentName = student.fullName;
        }
      }

      await sheet.save();
      created.push(sheet);
    }

    await recomputeRanks(assessment._id);
    return res.status(201).json({
      data: {
        batchId,
        sheets: created.map((s) => serializeSheet(s, req)),
      },
    });
  } catch (err) {
    console.error('submitTeacherOmrSheets', err);
    return res.status(500).json({ message: err.message || 'Failed to submit sheets' });
  }
}

/**
 * Runs the CV bubble scanner on a single freshly-captured sheet photo and
 * returns the detected roll number / program / test name / answers for the
 * teacher to review before final submit. The raw upload is deleted for
 * clean scans; for questionable ones (failed, incomplete roll, multi-marks,
 * low confidence) it's kept in uploads/omr/raw-review/ so a reported
 * misread can be re-diagnosed against the actual source photo rather than
 * the already-warped corrected image.
 */
export async function previewTeacherOmrSheet(req, res) {
  const file = req.file;
  let scan;
  let assessmentTotalQuestions = null;
  let preparedPath = null;
  try {
    if (!file) return res.status(400).json({ message: 'sheet image is required' });

    const correctedFilename = `corrected-${Date.now()}-${Math.round(Math.random() * 1e9)}.jpg`;
    const correctedPath = path.join(CORRECTED_DIR, correctedFilename);

    // Camera capture only: run Adobe Scan prep, then the EXISTING upload scan()
    // on the prepared JPEG. Gallery/upload omits source (or sends anything
    // other than "camera") and keeps the previous path byte-for-byte.
    const isCamera = String(req.body?.source || '').toLowerCase() === 'camera';
    let scanInputPath = file.path;
    if (isCamera) {
      fs.mkdirSync(CORRECTED_DIR, { recursive: true });
      const preparedFilename = `camera-prep-${Date.now()}-${Math.round(Math.random() * 1e9)}.jpg`;
      preparedPath = path.join(CORRECTED_DIR, preparedFilename);
      const prepared = await prepareCameraOmrSheet(file.path, preparedPath);
      if (!prepared?.ok || !prepared?.croppedImageSaved || !fs.existsSync(preparedPath)) {
        return res.json({
          data: {
            ok: false,
            error: prepared?.error || prepared?.message || 'Scan quality is too low. Please scan again.',
            qualityScores: prepared?.qualityScores,
          },
        });
      }
      scanInputPath = preparedPath;
      if (prepared.qualityScores) {
        console.log('[omr-camera] prep scores', JSON.stringify(prepared.qualityScores));
      }
    }

    scan = await scanOmrSheet(scanInputPath, correctedPath);

    let assessmentProgram = null;
    let assessmentTestName = null;
    const assessmentId = oid(req.body?.assessmentId);
    if (assessmentId) {
      const assessment = await OmrAssessment.findById(assessmentId)
        .select('program testName totalQuestions')
        .lean();
      if (assessment) {
        assessmentTotalQuestions = Number(assessment.totalQuestions) || null;
        assessmentProgram = normalizeProgramLabel(assessment.program) || assessment.program || null;
        assessmentTestName = normalizeTestNameLabel(assessment.testName) || assessment.testName || null;
      }
    }

    if (!scan.ok) {
      console.warn(
        '[omr-preview] fail',
        scan.error || 'unreadable',
        `roll=${scan.rollNumber || '-'}`,
        `answered=${scan.answeredCount ?? '-'}`,
        `lock=${scan.warpLock ?? '-'}`,
        `method=${scan.localizationMethod || '-'}`,
      );
      return res.json({ data: { ok: false, error: scan.error || 'Could not read sheet' } });
    }

    console.log(
      '[omr-preview]',
      `roll=${scan.rollNumber || '-'} complete=${scan.rollNumberComplete}`,
      `program=${scan.program || '-'} test=${scan.testName || '-'}`,
      `conf=${scan.scanConfidence} answered=${scan.answeredCount}`,
    );

    const programMismatch = Boolean(
      assessmentProgram && scan.program && normalizeProgramLabel(scan.program) !== assessmentProgram,
    );
    const testNameMismatch = Boolean(
      assessmentTestName &&
        scan.testName &&
        normalizeTestNameLabel(scan.testName) !== assessmentTestName,
    );
    const correctedImageUrl = scan.correctedImageSaved
      ? absoluteUploadUrl(req, `/uploads/omr/corrected/${correctedFilename}`)
      : undefined;

    let studentFound = null;
    let studentName = null;
    if (scan.rollNumberComplete && scan.rollNumber) {
      const schoolAdminId = await resolveSchoolAdminIdForTeacher(req.user);
      const student = await findStudentByRollNumber(schoolAdminId, scan.rollNumber);
      studentFound = Boolean(student);
      studentName = student?.fullName || null;
    }

    return res.json({
      data: {
        ...scan,
        assessmentProgram,
        assessmentTestName,
        programMismatch,
        testNameMismatch,
        correctedImageUrl,
        studentFound,
        studentName,
      },
    });
  } catch (err) {
    console.error('previewTeacherOmrSheet', err);
    return res.status(500).json({ message: err.message || 'Failed to scan sheet' });
  } finally {
    if (preparedPath && preparedPath !== file?.path && fs.existsSync(preparedPath)) {
      // Prep JPEG is intermediate — corrected crop from scan() is what we keep.
      fs.unlink(preparedPath, () => {});
    }
    if (file?.path) {
      if (scanLooksProblematic(scan, assessmentTotalQuestions)) {
        keepRawForReview(file.path);
      } else {
        fs.unlink(file.path, () => {});
      }
    }
  }
}

/**
 * Fast per-frame check for the live auto-capture polling loop — no bubble
 * read, just "is a sheet visible / are the corner marks found / is the
 * lighting and focus good enough". Also returns an Adobe Scan–style
 * perspective-cropped sheet URL when the document boundary is found.
 * Always 200s with { data: {...} }; a bad frame is a normal polling
 * outcome, not an HTTP error.
 */
export async function quickCheckTeacherOmrSheet(req, res) {
  const file = req.file;
  let croppedPath = null;
  try {
    if (!file) return res.status(400).json({ message: 'sheet image is required' });
    fs.mkdirSync(CORRECTED_DIR, { recursive: true });
    const croppedFilename = `crop-${Date.now()}-${Math.round(Math.random() * 1e9)}.jpg`;
    croppedPath = path.join(CORRECTED_DIR, croppedFilename);
    const result = await quickCheckOmrSheet(file.path, croppedPath);
    const croppedSaved = Boolean(result?.croppedImageSaved) && fs.existsSync(croppedPath);
    if (!croppedSaved && croppedPath && fs.existsSync(croppedPath)) {
      fs.unlink(croppedPath, () => {});
      croppedPath = null;
    }
    const croppedImageUrl = croppedSaved
      ? absoluteUploadUrl(req, `/uploads/omr/corrected/${croppedFilename}`)
      : undefined;
    if (croppedImageUrl) {
      console.log('[omr-crop] quick-check crop ready', croppedImageUrl);
    } else {
      console.warn(
        '[omr-crop] quick-check produced no crop',
        `status=${result?.status || '-'}`,
        `savedFlag=${result?.croppedImageSaved}`,
      );
    }
    return res.json({
      data: {
        ...result,
        croppedImageUrl,
      },
    });
  } catch (err) {
    console.error('quickCheckTeacherOmrSheet', err);
    if (croppedPath && fs.existsSync(croppedPath)) fs.unlink(croppedPath, () => {});
    return res.status(500).json({ message: err.message || 'Failed to check sheet' });
  } finally {
    if (file?.path) {
      fs.unlink(file.path, () => {});
    }
  }
}

/**
 * Cheap per-frame check for the LIVE camera framing loop (called ~every
 * 750ms while the teacher aims the camera, before any full-res capture).
 * Never produces a crop file — no CORRECTED_DIR bookkeeping at all, unlike
 * quickCheckTeacherOmrSheet — peeked frames are thrown away regardless of
 * outcome, so there's nothing to serve back to the client except the status/
 * overlay JSON used to drive live status text + the live quad overlay.
 * Always 200s with { data: {...} }; a bad frame is a normal polling outcome.
 */
export async function peekTeacherOmrSheet(req, res) {
  const file = req.file;
  try {
    if (!file) return res.status(400).json({ message: 'sheet image is required' });
    const result = await peekOmrSheet(file.path);
    return res.json({ data: result });
  } catch (err) {
    console.error('peekTeacherOmrSheet', err);
    return res.status(500).json({ message: err.message || 'Failed to check sheet' });
  } finally {
    if (file?.path) {
      fs.unlink(file.path, () => {});
    }
  }
}

export async function updateOmrSheetResult(req, res) {
  try {
    const sheet = await OmrSheetResult.findById(req.params.sheetId);
    if (!sheet) return res.status(404).json({ message: 'Sheet not found' });
    const assessment = await OmrAssessment.findById(sheet.assessmentId);
    if (!assessment) return res.status(404).json({ message: 'Assessment not found' });

    const body = req.body || {};
    if (body.rollNumber != null) sheet.rollNumber = String(body.rollNumber).trim();
    if (body.studentName != null) sheet.studentName = String(body.studentName).trim();
    if (body.section != null) sheet.section = String(body.section).trim().toUpperCase();
    if (body.classNumber != null) sheet.classNumber = String(body.classNumber).trim();

    if (body.answers && typeof body.answers === 'object') {
      const answersObj = {};
      for (const [k, v] of Object.entries(body.answers)) {
        answersObj[String(k)] = normalizeOmrAnswerList(v);
      }
      applyGradeToSheet(sheet, assessment, answersObj);
      sheet.status = 'manual';
    }

    if (body.studentId) {
      const sid = oid(body.studentId);
      if (sid) sheet.studentId = sid;
    } else if (sheet.rollNumber && !sheet.studentId) {
      const student = await User.findOne({
        role: 'student',
        adminId: sheet.schoolAdminId,
        $or: [{ rollNumber: sheet.rollNumber }, { username: sheet.rollNumber }],
      })
        .select('_id fullName')
        .lean();
      if (student) {
        sheet.studentId = student._id;
        sheet.studentName = sheet.studentName || student.fullName;
      }
    }

    await sheet.save();
    await recomputeRanks(sheet.assessmentId);
    return res.json({ data: serializeSheet(sheet, req) });
  } catch (err) {
    console.error('updateOmrSheetResult', err);
    return res.status(500).json({ message: 'Failed to update sheet' });
  }
}

export async function listStudentOmrResults(req, res) {
  try {
    const studentId = oid(req.user.id || req.user._id);
    const rows = await OmrSheetResult.find({
      studentId,
      status: { $in: ['processed', 'manual'] },
    })
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    const assessmentIds = [...new Set(rows.map((r) => String(r.assessmentId)))];
    const assessments = await OmrAssessment.find({ _id: { $in: assessmentIds } })
      .select('name productCode classNumber subject examDate totalMarks questions')
      .lean();
    const byId = new Map(assessments.map((a) => [String(a._id), a]));

    return res.json({
      data: rows.map((r) => ({
        ...serializeSheet(r, req),
        assessment: byId.get(String(r.assessmentId)) || null,
      })),
    });
  } catch (err) {
    console.error('listStudentOmrResults', err);
    return res.status(500).json({ message: 'Failed to load results' });
  }
}

export async function listTeacherOmrResults(req, res) {
  try {
    const assessmentId = oid(req.params.id);
    if (!assessmentId) return res.status(400).json({ message: 'assessment id required' });
    const schoolAdminId = await resolveSchoolAdminIdForTeacher(req.user);
    const filter = { assessmentId };
    if (schoolAdminId) filter.schoolAdminId = schoolAdminId;
    if (req.query.section) filter.section = String(req.query.section).toUpperCase();
    if (req.query.classNumber) filter.classNumber = String(req.query.classNumber);
    const rows = await OmrSheetResult.find(filter).sort({ percentage: -1, createdAt: -1 }).limit(2000);
    return res.json({ data: rows.map((r) => serializeSheet(r, req)) });
  } catch (err) {
    console.error('listTeacherOmrResults', err);
    return res.status(500).json({ message: 'Failed to list results' });
  }
}
