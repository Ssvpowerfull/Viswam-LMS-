import { rankOmrEntries, rankOmrScopes, rankOmrSchools, normalizeOmrState } from '../services/omrRanking.js';
import OmrRoster from '../models/OmrRoster.js';
import { parseOmrRoster, findOmrStudent, hydrateOmrStudentNames, matchRosterStudent, rosterRollKey } from '../services/omrRoster.js';
import { assertRosterVersion, assertRosterRevision, rosterRevision, clearOmrRosterNameCopies } from '../services/omrRosterManagement.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import OmrAssessment from '../models/OmrAssessment.js';
import OmrRankRelease from '../models/OmrRankRelease.js';
import OmrSheetResult from '../models/OmrSheetResult.js';
import OmrScanJob from '../models/OmrScanJob.js';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import School from '../models/School.js';
import {
  buildQuestionsFromKey,
  missingAnswerKeyNumbers,
  cbaResponseColumns,
  formatMarkedOptions,
  gradeOmrAnswers,
  isCbaOmrProgramme,
  normalizeOmrAnswerList,
  parseAnswerKeyCsv,
  resolveCbaSubject,
  resolveStoredExamName,
  subjectsForAssessment,
} from '../services/omrService.js';
import { toPublicMediaUrl } from '../utils/mediaUrl.js';
import {
  detectLive,
  processOmrSheet,
  normalizeProgramLabel,
  normalizeTestNameLabel,
} from '../services/omrScanService.js';
import {
  getExplicitProductAssignmentsForAdmin,
  resolveProductCodesForAdmin,
  classLicensedInAssignment,
  explicitAssignmentsFromStored,
} from '../services/productLicenseService.js';
import { productCodesMatchCatalog } from '../utils/productCatalogMatch.js';
import { normalizeProductCode } from '../constants/products.js';
import { isOmrStreamLicensedForSchool, isAcademicStreamCode, ACADEMIC_STREAM_OPTIONS } from '../constants/academicStreams.js';
import { resolveStudentClassNumber, normalizeClassNumberLabel } from '../utils/studentClassContent.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OMR_UPLOAD_DIR = path.resolve(__dirname, '../uploads/omr');
const CORRECTED_DIR = path.join(__dirname, '../uploads/omr/corrected');
const RAW_REVIEW_DIR = path.join(__dirname, '../uploads/omr/raw-review');
const SHEETS_DIR = path.join(__dirname, '../uploads/omr/sheets');

/**
 * Whether a scan result is worth keeping the raw source photo for —
 * without it, a reported misread can only be re-diagnosed against the
 * already-warped "corrected" image, which is unreliable (re-running
 * localization on an already-canonical-sized image gives misleading
 * results). Only kept for scans that actually look questionable, so this
 * doesn't retain a raw copy of every clean scan.
 */
function scanLooksProblematic(scan, totalQuestions, questions = []) {
  if (!scan) return true;
  if (!scan.ok) return true;
  if (scan.rollNumberComplete === false) return true;
  if (Array.isArray(scan.multiMarkedQuestions) && scan.multiMarkedQuestions.length > 0) {
    const byNumber = new Map((questions || []).map((q) => [Number(q.number), q]));
    const hasUnexpectedMulti = scan.multiMarkedQuestions.some((number) => {
      const expected = normalizeOmrAnswerList(byNumber.get(Number(number))?.correctAnswers);
      const marked = normalizeOmrAnswerList(scan.answers?.[String(number)] ?? scan.answers?.[number]);
      return (
        expected.length < 2 ||
        expected.length !== marked.length ||
        expected.some((v, i) => v !== marked[i])
      );
    });
    if (hasUnexpectedMulti) return true;
  }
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

/** Pen mark on program/test row — readable enough to compare with the selected exam. */
function headerBubbleReadable(confidence, scanWarnings, ambiguousFlag, minConfidence = 0.55) {
  const conf = Number(confidence);
  if (!Number.isFinite(conf) || conf < minConfidence) return false;
  if (Array.isArray(scanWarnings) && scanWarnings.includes(ambiguousFlag)) return false;
  return true;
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

/** Resolve only files stored below uploads/omr. Public URLs may be absolute
 * or relative, but are never allowed to escape the OMR upload directory. */
function localOmrFilePath(value) {
  if (!value) return null;
  let pathname = String(value).trim();
  try {
    if (/^https?:\/\//i.test(pathname)) pathname = new URL(pathname).pathname;
  } catch {
    return null;
  }
  try {
    pathname = decodeURIComponent(pathname).replace(/\\/g, '/');
  } catch {
    return null;
  }
  const marker = '/uploads/omr/';
  const markerIndex = pathname.toLowerCase().indexOf(marker);
  if (markerIndex < 0) return null;
  const relativePath = pathname.slice(markerIndex + marker.length);
  const resolved = path.resolve(OMR_UPLOAD_DIR, relativePath);
  const rootPrefix = `${OMR_UPLOAD_DIR}${path.sep}`;
  return resolved.startsWith(rootPrefix) ? resolved : null;
}

async function deleteOmrStoredFiles(...values) {
  const paths = [...new Set(values.map(localOmrFilePath).filter(Boolean))];
  const failures = [];
  await Promise.all(
    paths.map(async (filePath) => {
      try {
        await fs.promises.unlink(filePath);
      } catch (err) {
        if (err?.code !== 'ENOENT') failures.push({ filePath, error: err });
      }
    }),
  );
  for (const failure of failures) {
    console.error('Failed to delete OMR stored file', failure.filePath, failure.error);
  }
  return failures.length;
}

/** Accepts an ObjectId, id string, or a populated `{ _id }` doc. */
function schoolAdminIdFromValue(value) {
  if (!value) return null;
  if (typeof value !== 'object') return oid(value);
  if (typeof value.toHexString === 'function') return oid(value.toHexString());
  return oid(value._id || value.id || value.userId);
}

function sheetsForSchool(sheets, schoolAdminId) {
  const key = String(schoolAdminId || '');
  if (!key) return [];
  return (sheets || []).filter((s) => String(s.schoolAdminId || '') === key);
}

function stampLeaderboardSchoolNames(board, sheets, schoolNames, fallbackName) {
  const sheetSchool = new Map(
    (sheets || []).map((s) => [String(s._id), schoolNames.get(String(s.schoolAdminId)) || fallbackName]),
  );
  const stampEntry = (entry) => {
    if (!entry) return entry;
    return { ...entry, schoolName: sheetSchool.get(String(entry.sheetId)) || fallbackName };
  };
  const stampSection = (section) => ({
    topper: stampEntry(section?.topper || null),
    entries: (section?.entries || []).map(stampEntry),
  });
  return {
    overall: stampSection(board.overall),
    bySubject: (board.bySubject || []).map((s) => ({ ...stampSection(s), subject: s.subject })),
  };
}

async function schoolLeaderboardPayload(req, assessment, sheets, schoolAdminId) {
  await hydrateOmrStudentNames(sheets);
  const scoped = sheetsForSchool(sheets, schoolAdminId);
  const schoolNames = await resolveSchoolNames(scoped.length ? scoped : [{ schoolAdminId }]);
  const fallbackName = schoolNames.get(String(schoolAdminId)) || null;
  const board = computeOmrLeaderboard(scoped, assessment);
  const population = await OmrSheetResult.find({ assessmentId: assessment._id, status: { $in: ['processed', 'manual'] } }).lean();
  await hydrateOmrStudentNames(population);
  const profiles = await resolveSchoolProfiles(population);
  const nationalBoard = computeOmrLeaderboard(population, assessment);
  const metadata = new Map(population.map(s => [String(s._id), { schoolAdminId: String(s.schoolAdminId),
    ...profiles.get(String(s.schoolAdminId)) }]));
  const stampRanks = (local, all) => {
    const ranked = rankOmrScopes(all.entries.map(e => ({ ...e, ...metadata.get(e.sheetId) })));
    const ranks = new Map(ranked.map(e => [e.sheetId, e]));
    const stamp = e => e ? { ...e, ...ranks.get(e.sheetId), rank: e.rank } : null;
    return { topper: stamp(local.topper), entries: local.entries.map(stamp) };
  };
  const stamped = stampLeaderboardSchoolNames(board, scoped, schoolNames, fallbackName);
  const payload = {
    assessment: serializeAssessment(assessment, req),
    schoolName: fallbackName,
    overall: stampRanks(stamped.overall, nationalBoard.overall),
    bySubject: stamped.bySubject.map(s => ({ ...stampRanks(s, nationalBoard.bySubject.find(n => n.subject === s.subject) || { entries: [] }), subject: s.subject })),
    schools: rankOmrSchools(nationalBoard.overall.entries.map(e => ({ ...e, ...metadata.get(e.sheetId) })))
      .map(({ topper, ...school }) => school),
  };
  const release = await OmrRankRelease.findOne({ key: testReportGroupKey(assessment) }).lean();
  return applyLeaderboardRelease(payload, release);
}

async function serializeSheetsWithSchool(rows, req, assessment, assessmentsById = null, { forSchools = false } = {}) {
  await hydrateOmrStudentNames(rows);
  const schoolNames = await resolveSchoolNames(rows);
  const catalog = assessmentsById || new Map([[String(assessment._id), assessment]]);
  const rankings = await assessmentRankMap(catalog);
  const releases = forSchools
    ? await releasesForKeys([...catalog.values()].map((row) => testReportGroupKey(row)))
    : new Map();
  return rows.map((r) => {
    const rowAssessment =
      (assessmentsById && assessmentsById.get(String(r.assessmentId))) || assessment;
    const base = {
      ...serializeSheet(r, req, rowAssessment),
      ...rankings.get(String(r._id)),
      schoolName: schoolNames.get(String(r.schoolAdminId)) || null,
    };
    if (!forSchools) return base;
    return applySchoolRankRelease(base, releases.get(testReportGroupKey(rowAssessment)));
  });
}

async function assessmentRankMap(assessmentsById) {
  const population = await OmrSheetResult.find({ assessmentId: { $in: [...assessmentsById.keys()] },
    status: { $in: ['processed', 'manual'] } }).select('_id assessmentId schoolAdminId answers').lean();
  const profiles = await resolveSchoolProfiles(population);
  const ranks = new Map();
  for (const [id, assessment] of assessmentsById) {
    const entries = population.filter(s => String(s.assessmentId) === id).map(s => ({ ...s,
      ...gradeOmrAnswers(assessment, s.answers || {}), state: profiles.get(String(s.schoolAdminId))?.state }));
    for (const row of rankOmrScopes(entries)) ranks.set(String(row._id), {
      rankSchool: row.rankSchool, rankState: row.rankState, rankNational: row.rankNational, state: row.state,
    });
  }
  return ranks;
}

/**
 * School-scoped sheets for one paper. When the exact assessment has no rows,
 * fall back to sibling papers in the same test group (testName + program +
 * class) — same empty-result fallback Super Admin uses via includeRelated.
 * Older scans were sometimes saved against a sibling subject row for the
 * same physical OMR paper.
 */
async function findSchoolOmrSheetRows(assessment, schoolAdminId, query = {}) {
  const assessmentId = assessment?._id;
  const baseFilter = { schoolAdminId };
  if (query.section) baseFilter.section = String(query.section).toUpperCase();
  if (query.classNumber) baseFilter.classNumber = String(query.classNumber);

  const assessmentsById = new Map([[String(assessmentId), assessment]]);
  let rows = await OmrSheetResult.find({ ...baseFilter, assessmentId })
    .sort({ percentage: -1, createdAt: -1 })
    .limit(2000);

  if (
    rows.length === 0 &&
    assessment?.testName &&
    String(assessment.testName).trim()
  ) {
    const relatedAssessments = await OmrAssessment.find({
      testName: assessment.testName,
      program: assessment.program || '',
      classNumber: assessment.classNumber || '',
      status: { $in: ['published', 'closed'] },
    }).lean();
    if (relatedAssessments.length > 1) {
      for (const row of relatedAssessments) {
        assessmentsById.set(String(row._id), row);
      }
      rows = await OmrSheetResult.find({
        ...baseFilter,
        assessmentId: { $in: relatedAssessments.map((row) => row._id) },
      })
        .sort({ percentage: -1, createdAt: -1 })
        .limit(2000);
    }
  }

  return { rows, assessmentsById };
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

function parseJsonList(raw) {
  try {
    if (!raw) return [];
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Reuse a path already written by /process — never accept an arbitrary URL. */
function storedOmrUploadPath(value) {
  if (value == null) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  let pathname = raw;
  try {
    if (/^https?:\/\//i.test(raw)) pathname = new URL(raw).pathname;
  } catch {
    return null;
  }
  const rel = (pathname.startsWith('/') ? pathname : `/${pathname}`).replace(/\/{2,}/g, '/');
  if (rel.includes('..')) return null;
  if (!/^\/uploads\/omr\/(corrected|sheets|raw-review)\//i.test(rel)) return null;
  return rel;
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

function serializeSheet(doc, req, assessment) {
  const s = doc.toObject ? doc.toObject() : doc;
  const answers =
    s.answers instanceof Map
      ? Object.fromEntries([...s.answers.entries()].map(([k, v]) => [k, v]))
      : s.answers || {};
  const graded = assessment ? gradeOmrAnswers(assessment, answers) : null;
  return {
    ...s,
    id: String(s._id),
    assessmentId: String(s.assessmentId),
    imageUrl: publicUrl(req, s.imageUrl),
    correctedImageUrl: publicUrl(req, s.correctedImageUrl),
    answers,
    // Always expose scores from the same current answer key used by the
    // consolidated test report. Stored scores are retained in MongoDB for
    // audit/history, but must not make this view disagree after a key edit.
    marksObtained: graded?.marksObtained ?? s.marksObtained,
    totalMarks: graded?.totalMarks ?? s.totalMarks,
    percentage: graded?.percentage ?? s.percentage,
    correctCount: graded?.correctCount ?? s.correctCount,
    wrongCount: graded?.wrongCount ?? s.wrongCount,
    skippedCount: graded?.skippedCount ?? s.skippedCount,
    subjectMarks: graded?.subjectMarks || {},
  };
}

function answerKeyMissingBody(missing) {
  const shown = missing.length > 10 ? `${missing.slice(0, 10).join(', ')} and ${missing.length - 10} more` : missing.join(', ');
  return {
    message: `Add the answer key for every question before publishing (missing: ${shown})`,
    code: 'ANSWER_KEY_INCOMPLETE',
    missingAnswerKey: missing,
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
  const assessment = await OmrAssessment.findById(assessmentId).lean();
  const sheets = await OmrSheetResult.find({ assessmentId, status: { $in: ['processed', 'manual'] } })
    .select('_id schoolAdminId classNumber section answers').lean();
  const graded = sheets.map(row => ({ ...row, ...gradeOmrAnswers(assessment, row.answers) }));
  const ops = [];
  for (const [field, groupKey] of [
    ['rankSchool', row => String(row.schoolAdminId)],
    ['rankClass', row => JSON.stringify([String(row.schoolAdminId), row.classNumber || ''])],
    ['rankSection', row => JSON.stringify([String(row.schoolAdminId), row.classNumber || '', row.section || ''])],
  ]) {
    const groups = new Map();
    for (const row of graded) {
      const key = groupKey(row);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
    for (const rows of groups.values()) for (const row of rankOmrEntries(rows)) {
      ops.push({ updateOne: { filter: { _id: row._id }, update: { $set: { [field]: row.rank } } } });
    }
  }
  if (ops.length) await OmrSheetResult.bulkWrite(ops, { ordered: false });
}

const round1 = (n) => Math.round((Number(n) || 0) * 10) / 10;

function toLeaderboardEntry(sheet, marksObtained, totalMarks, percentage, subjectMarks = {}) {
  return {
    subjectMarks,
    sheetId: String(sheet._id),
    studentId: sheet.studentId ? String(sheet.studentId) : null,
    studentName: sheet.studentName || null,
    rollNumber: sheet.rollNumber || null,
    classNumber: sheet.classNumber || null,
    section: sheet.section || null,
    marksObtained: Math.round((Number(marksObtained) || 0) * 100) / 100,
    totalMarks: Number(totalMarks) || 0,
    percentage: round1(percentage),
  };
}

function rankEntries(entries) { return rankOmrEntries(entries); }

function gradedLeaderboardEntry(sheet, assessment) {
  const graded = gradeOmrAnswers(assessment, sheet.answers);
  return toLeaderboardEntry(sheet, graded.marksObtained, graded.totalMarks, graded.percentage, graded.subjectMarks);
}

/**
 * Builds an Overall leaderboard (ranked by percentage/marks across the whole
 * paper) plus a Subject-wise leaderboard (ranked within just the questions
 * tagged with each subject) from a set of graded sheets for one assessment.
 * Always computed fresh from current OmrSheetResult rows — no separate
 * "publish" step, so it reflects the latest submitted/edited results automatically.
 */
function computeOmrLeaderboard(sheets, assessment) {
  const questions = Array.isArray(assessment?.questions) ? assessment.questions : [];

  const overallEntries = rankEntries(
    sheets.map((s) => gradedLeaderboardEntry(s, assessment)),
  );
  const overall = { topper: overallEntries[0] || null, entries: overallEntries };

  const subjects = [...new Set(questions.map((q) => String(q.subject || '').trim()).filter(Boolean))];

  if (!subjects.length) {
    const label = assessment?.subject || 'Overall';
    return { overall, bySubject: [{ subject: label, topper: overall.topper, entries: overall.entries }] };
  }

  const bySubject = subjects.map((subject) => {
    const subjectQuestions = questions.filter((q) => String(q.subject || '').trim() === subject);
    const entries = rankEntries(
      sheets.map((s) => {
        const graded = gradeOmrAnswers({ questions: subjectQuestions }, s.answers);
        return toLeaderboardEntry(s, graded.marksObtained, graded.totalMarks, graded.percentage);
      }),
    );
    return { subject, topper: entries[0] || null, entries };
  });

  return { overall, bySubject };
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
    const classNumber = normalizeClassNumberLabel(body.classNumber) || String(body.classNumber || '').trim();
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

    // No invented answer key: a paper without one can only be a draft.
    const questions = parseQuestionsBody(body, totalQuestions);

    const targetSchoolAdminIds = Array.isArray(body.targetSchoolAdminIds)
      ? body.targetSchoolAdminIds.map(oid).filter(Boolean)
      : [];
    const sections = Array.isArray(body.sections)
      ? body.sections.map((s) => String(s).trim().toUpperCase()).filter(Boolean)
      : [];

    const storedExam = resolveStoredExamName(productCode, body.productName, body.examName);
    if (storedExam.error) return res.status(400).json({ message: storedExam.error });

    const publish = Boolean(body.publish);
    if (publish) {
      const missingKey = missingAnswerKeyNumbers(questions, totalQuestions);
      if (missingKey.length) return res.status(400).json(answerKeyMissingBody(missingKey));
      const sheetTestName = normalizeTestNameLabel(body.testName);
      const sheetProgram = normalizeProgramLabel(body.program);
      if (!sheetTestName) {
        return res.status(400).json({
          message: 'Sheet Test Name bubble is required to publish (needed for Test reports)',
        });
      }
      if (!sheetProgram) {
        return res.status(400).json({
          message: 'Sheet Program bubble is required to publish (needed for Test reports)',
        });
      }
    }

    const cbaSubject = resolveCbaSubject(productCode, body.productName, subject);
    const doc = await OmrAssessment.create({
      name,
      productCode,
      productName: String(body.productName || '').trim() || undefined,
      classNumber,
      subject: cbaSubject || subject,
      examName: storedExam.examName,
      program: normalizeProgramLabel(body.program) || undefined,
      testName: normalizeTestNameLabel(body.testName) || undefined,
      stream: cbaSubject ? undefined : String(body.stream || '').trim().toUpperCase() || undefined,
      examDate: body.examDate ? new Date(body.examDate) : undefined,
      durationMinutes: Number(body.durationMinutes) || 30,
      totalQuestions,
      totalMarks,
      rollNumberLength: Math.min(10, Math.max(2, Number(body.rollNumberLength) || 10)),
      rollNumberAlignment: body.rollNumberAlignment === 'right' ? 'right' : 'left',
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

function productOnlyAssignments(codes) {
  return [...new Set(codes.map((code) => String(code || '').trim().toUpperCase()).filter(Boolean))].map(
    (productCode) => ({
      productCode,
      classesFrom: '',
      classesTo: '',
      maxStrength: 1,
      classLicenses: [],
    }),
  );
}

/** Schools that will see this paper, using the same license rules as OMR assignments. */
export async function listOmrAssignmentSchools(req, res) {
  try {
    const productCode = String(req.query.productCode || '').trim().toUpperCase();
    if (!productCode) return res.json({ data: [] });

    const assessment = {
      productCode,
      productName: String(req.query.productName || '').trim(),
      classNumber: String(req.query.classNumber || '').trim(),
      stream: String(req.query.stream || '').trim().toUpperCase(),
      subject: String(req.query.subject || '').trim(),
      name: '',
      examName: '',
      testName: '',
    };

    const schools = await School.find({ isActive: { $ne: false } })
      .select('name schoolCode adminUserId contactPerson productAssignments productCodes primaryProductCode')
      .lean();
    const adminIds = schools.map((school) => school.adminUserId).filter(Boolean);
    const admins = adminIds.length
      ? await User.find({ _id: { $in: adminIds }, isActive: { $ne: false } })
          .select('fullName name email schoolName productAssignments productCodes primaryProductCode')
          .lean()
      : [];
    const adminById = new Map(admins.map((admin) => [String(admin._id), admin]));

    const rows = [];
    for (const school of schools) {
      const admin = adminById.get(String(school.adminUserId || ''));
      if (!admin) continue;
      const assignments = explicitAssignmentsFromStored(
        school.productAssignments,
        admin.productAssignments,
      );
      const access = assignments.length
        ? { codes: productCodesFromAssignments(assignments), assignments }
        : (() => {
            const codes = productOnlyAssignments([
              ...(school.productCodes || []),
              school.primaryProductCode,
              ...(admin.productCodes || []),
              admin.primaryProductCode,
            ]);
            return { codes: codes.map((row) => row.productCode), assignments: codes };
          })();
      if (!assessmentMatchesSchoolAccess(assessment, access)) continue;
      rows.push({
        id: String(admin._id),
        schoolName: school.name || admin.schoolName || admin.fullName || admin.name || 'School',
        schoolCode: school.schoolCode || '',
        email: admin.email || '',
        contactPerson: school.contactPerson || admin.fullName || admin.name || '',
      });
    }

    rows.sort((a, b) =>
      String(a.schoolName).localeCompare(String(b.schoolName), undefined, { sensitivity: 'base' }),
    );
    return res.json({ data: rows });
  } catch (err) {
    console.error('listOmrAssignmentSchools', err);
    return res.status(500).json({ message: 'Failed to list schools for this paper' });
  }
}

export async function listOmrAssessments(req, res) {
  try {
    const filter = {};
    if (req.query.productCode) filter.productCode = String(req.query.productCode).toUpperCase();
    if (req.query.classNumber) filter.classNumber = String(req.query.classNumber);
    if (req.query.status) filter.status = String(req.query.status);

    const rows = await OmrAssessment.find(filter).sort({ updatedAt: -1 }).limit(500).lean();

    // Optional school filter: exams for programs + stream combinations licensed to that school.
    if (req.query.schoolAdminId) {
      const id = oid(req.query.schoolAdminId);
      if (id) {
        const access = await loadSchoolProductAccess(id);
        const matched = rows.filter((row) => assessmentMatchesSchoolAccess(row, access));
        return res.json({ data: matched.map((r) => serializeAssessment(r, req)) });
      }
    }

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
    if (body.classNumber != null) {
      doc.classNumber =
        normalizeClassNumberLabel(body.classNumber) || String(body.classNumber).trim();
    }
    if (body.subject != null) doc.subject = String(body.subject).trim();
    if (body.program != null) doc.program = normalizeProgramLabel(body.program) || undefined;
    if (body.testName != null) doc.testName = normalizeTestNameLabel(body.testName) || undefined;
    if (body.stream != null) {
      const streamVal = String(body.stream).trim().toUpperCase();
      if (streamVal) doc.stream = streamVal;
      else doc.set('stream', undefined);
    }
    if (body.examDate != null) doc.examDate = body.examDate ? new Date(body.examDate) : undefined;
    if (body.durationMinutes != null) doc.durationMinutes = Number(body.durationMinutes) || doc.durationMinutes;
    if (body.totalQuestions != null) doc.totalQuestions = Number(body.totalQuestions) || doc.totalQuestions;
    if (body.totalMarks != null) doc.totalMarks = Number(body.totalMarks);
    if (body.rollNumberLength != null) {
      const length = Number(body.rollNumberLength);
      if (!Number.isInteger(length) || length < 2 || length > 10) {
        return res.status(400).json({ message: 'rollNumberLength must be an integer from 2 to 10' });
      }
      doc.rollNumberLength = length;
    }
    if (body.rollNumberAlignment != null) {
      doc.rollNumberAlignment = body.rollNumberAlignment === 'right' ? 'right' : 'left';
    }
    if (body.instructions != null) doc.instructions = String(body.instructions).trim();
    if (Array.isArray(body.targetSchoolAdminIds)) {
      doc.targetSchoolAdminIds = body.targetSchoolAdminIds.map(oid).filter(Boolean);
    }
    if (Array.isArray(body.sections)) {
      doc.sections = body.sections.map((s) => String(s).trim().toUpperCase()).filter(Boolean);
    }

    const nextProductCode = body.productCode != null ? String(body.productCode).trim().toUpperCase() : doc.productCode;
    const nextProductName = body.productName != null ? String(body.productName).trim() : doc.productName;
    const nextExamName = body.examName != null ? body.examName : doc.examName;
    const storedExam = resolveStoredExamName(nextProductCode, nextProductName, nextExamName);
    if (storedExam.error) return res.status(400).json({ message: storedExam.error });
    if (body.examName != null || isCbaOmrProgramme(nextProductCode, nextProductName)) {
      doc.examName = storedExam.examName;
    }
    const cbaSubject = resolveCbaSubject(
      nextProductCode,
      nextProductName,
      body.subject != null ? body.subject : doc.subject,
    );
    if (cbaSubject) {
      doc.subject = cbaSubject;
      doc.set('stream', undefined);
    }

    const questions = parseQuestionsBody(body, doc.totalQuestions);
    if (questions.length) {
      doc.questions = questions;
      doc.totalQuestions = Math.max(doc.totalQuestions, questions.length);
    }

    const willPublish = body.status === 'published' || body.publish === true;

    if (willPublish) {
      const sheetTestName =
        body.testName != null
          ? normalizeTestNameLabel(body.testName)
          : normalizeTestNameLabel(doc.testName) || String(doc.testName || '').trim() || null;
      const sheetProgram =
        body.program != null
          ? normalizeProgramLabel(body.program)
          : normalizeProgramLabel(doc.program) || String(doc.program || '').trim() || null;
      if (!sheetTestName) {
        return res.status(400).json({
          message: 'Sheet Test Name bubble is required to publish (needed for Test reports)',
        });
      }
      if (!sheetProgram) {
        return res.status(400).json({
          message: 'Sheet Program bubble is required to publish (needed for Test reports)',
        });
      }
      const missingKey = missingAnswerKeyNumbers(doc.questions, doc.totalQuestions);
      if (missingKey.length) return res.status(400).json(answerKeyMissingBody(missingKey));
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

    const questions = buildQuestionsFromKey(rows, doc.totalQuestions || rows.length);
    const totalQuestions = Math.max(doc.totalQuestions || 0, questions.length);
    // A published paper is graded with this key, so it must stay complete.
    const missingKey = missingAnswerKeyNumbers(questions, totalQuestions);
    if (doc.status === 'published' && missingKey.length) return res.status(400).json(answerKeyMissingBody(missingKey));
    doc.questions = questions;
    doc.totalQuestions = totalQuestions;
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

/** Batch-resolves schoolAdminId -> school identity ({ schoolName, schoolCode }),
 * for surfacing school identity on cross-school (super admin) OMR views —
 * mirrors the role:'admin' + $in + schoolName lookup used for the
 * school-assignment picker, then falls back to the linked School profile for
 * the name/code the admin user row doesn't carry. */
async function resolveSchoolProfiles(rowsOrIds, key = 'schoolAdminId') {
  const ids = Array.isArray(rowsOrIds)
    ? [...new Set(rowsOrIds.map((r) => (typeof r === 'string' ? r : String(r?.[key] || ''))).filter(Boolean))]
    : [];
  if (!ids.length) return new Map();
  const admins = await User.find({ _id: { $in: ids }, role: 'admin' })
    .select('schoolName fullName schoolCode schoolId schoolDetails.state')
    .lean();
  const schoolIds = [...new Set(admins.map((a) => String(a.schoolId || '')).filter(Boolean))];
  const schools = schoolIds.length
    ? await School.find({ _id: { $in: schoolIds } })
        .select('name schoolCode schoolDetails.state')
        .lean()
    : [];
  const schoolById = new Map(schools.map((s) => [String(s._id), s]));
  const rosters = await OmrRoster.find({ schoolAdminId: { $in: ids } }).select('schoolAdminId schoolName state').lean();
  const rosterById = new Map(rosters.map(r => [String(r.schoolAdminId), r]));
  return new Map(
    admins.map((a) => {
      const school = a.schoolId ? schoolById.get(String(a.schoolId)) : null;
      return [
        String(a._id),
        {
          schoolName: a.schoolName || school?.name || a.fullName || 'School',
          schoolCode: a.schoolCode || school?.schoolCode || '',
          state: normalizeOmrState(rosterById.get(String(a._id))?.state || a.schoolDetails?.state || school?.schoolDetails?.state) || null,
        },
      ];
    }),
  );
}

/** schoolAdminId -> display name only (the shape most OMR views need). */
async function resolveSchoolNames(rowsOrIds, key = 'schoolAdminId') {
  const profiles = await resolveSchoolProfiles(rowsOrIds, key);
  return new Map([...profiles.entries()].map(([id, p]) => [id, p.schoolName]));
}

export async function listOmrResults(req, res) {
  try {
    const assessmentId = oid(req.params.id || req.query.assessmentId);
    if (!assessmentId) return res.status(400).json({ message: 'assessmentId required' });

    const assessment = await OmrAssessment.findById(assessmentId).lean();
    if (!assessment) return res.status(404).json({ message: 'Assessment not found' });

    const filter = { assessmentId };
    if (req.query.schoolAdminId) {
      const sid = oid(req.query.schoolAdminId);
      if (sid) filter.schoolAdminId = sid;
    }
    if (req.query.classNumber) filter.classNumber = String(req.query.classNumber);
    if (req.query.section) filter.section = String(req.query.section).toUpperCase();

    let rows = await OmrSheetResult.find(filter)
      .sort({ percentage: -1, createdAt: -1 })
      .limit(2000);
    let resultAssessmentIds = [assessmentId];
    const assessmentsById = new Map([[String(assessmentId), assessment]]);

    // Older mobile builds could associate a scan with a sibling subject row
    // representing the same physical OMR paper. Do not mix those rows into a
    // populated exact result; use the logical test group strictly as an empty
    // result fallback requested by the Super Admin assignment view.
    if (
      rows.length === 0 &&
      String(req.query.includeRelated || '').toLowerCase() === 'true' &&
      assessment.testName
    ) {
      const relatedAssessments = await OmrAssessment.find({
        testName: assessment.testName,
        program: assessment.program || '',
        classNumber: assessment.classNumber || '',
      }).lean();
      if (relatedAssessments.length > 1) {
        resultAssessmentIds = relatedAssessments.map((row) => row._id);
        for (const row of relatedAssessments) assessmentsById.set(String(row._id), row);
        rows = await OmrSheetResult.find({
          ...filter,
          assessmentId: { $in: resultAssessmentIds },
        })
          .sort({ percentage: -1, createdAt: -1 })
          .limit(2000);
      }
    }

    await hydrateOmrStudentNames(rows);
    const ranks = await assessmentRankMap(assessmentsById);
    const schoolProfiles = await resolveSchoolProfiles(rows);
    const data = rows
      .map((r) => {
        const profile = schoolProfiles.get(String(r.schoolAdminId)) || null;
        const rowAssessment = assessmentsById.get(String(r.assessmentId)) || assessment;
        return {
          ...serializeSheet(r, req, rowAssessment),
          schoolName: profile?.schoolName || null,
          schoolCode: profile?.schoolCode || null,
          ...ranks.get(String(r._id)),
        };
      })
      .sort((a, b) => (a.rankNational ?? Number.MAX_SAFE_INTEGER) - (b.rankNational ?? Number.MAX_SAFE_INTEGER));
    return res.json({ data });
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

    const schoolNames = await resolveSchoolNames(rows);
    const bySchoolWithNames = avg(bySchool).map((s) => ({ ...s, schoolName: schoolNames.get(s.key) || null }));

    return res.json({
      data: {
        assessment: serializeAssessment(assessment, req),
        totalSheets: rows.length,
        averagePercentage: rows.length
          ? Math.round((rows.reduce((s, r) => s + (r.percentage || 0), 0) / rows.length) * 10) / 10
          : 0,
        bySchool: bySchoolWithNames,
        byClass: avg(byClass),
        bySection: avg(bySection),
      },
    });
  } catch (err) {
    console.error('getOmrAnalytics', err);
    return res.status(500).json({ message: 'Failed to load analytics' });
  }
}

/** Cross-school leaderboard for one assessment — ranks every school that has
 * scanned sheets by average percentage, with each school's topper. Distinct
 * from recomputeRanks' rankSchool (which is an intra-school rank), and from
 * the per-school "school results" summary (which is scoped to one admin's
 * own school across many assessments) — this ranks many schools against
 * each other on a single assessment. */
export async function getOmrSchoolLeaderboard(req, res) {
  try {
    const assessmentId = oid(req.params.id);
    if (!assessmentId) return res.status(400).json({ message: 'id required' });
    const assessment = await OmrAssessment.findById(assessmentId).lean();
    if (!assessment) return res.status(404).json({ message: 'Assessment not found' });

    const sheets = await OmrSheetResult.find({
      assessmentId,
      status: { $in: ['processed', 'manual'] },
    })
      .select('schoolAdminId studentId studentName rollNumber classNumber section marksObtained totalMarks percentage answers')
      .lean();

    await hydrateOmrStudentNames(sheets);
    const profiles = await resolveSchoolProfiles(sheets);
    const schools = rankOmrSchools(sheets.map(row => ({ ...gradedLeaderboardEntry(row, assessment),
      schoolAdminId: String(row.schoolAdminId), ...profiles.get(String(row.schoolAdminId)) })));

    return res.json({
      data: {
        assessment: serializeAssessment(assessment, req),
        schools,
      },
    });
  } catch (err) {
    console.error('getOmrSchoolLeaderboard', err);
    return res.status(500).json({ message: 'Failed to load school leaderboard' });
  }
}

// ─── Teacher / Admin scoped lists ────────────────────────────────────────────

async function resolveSchoolAdminIdForTeacher(teacherUser) {
  const fromToken =
    schoolAdminIdFromValue(teacherUser?.adminId) ||
    schoolAdminIdFromValue(teacherUser?.schoolAdminId) ||
    schoolAdminIdFromValue(teacherUser?.assignedAdmin);
  if (fromToken) return fromToken;
  const teacherId = teacherUser?.id || teacherUser?._id || teacherUser?.userId;
  if (!teacherId) return null;
  const teacher = await Teacher.findById(teacherId).select('adminId').lean();
  if (teacher?.adminId) return oid(teacher.adminId);
  const full = await User.findById(teacherId).select('assignedAdmin').lean();
  return schoolAdminIdFromValue(full?.assignedAdmin);
}

function productCodesFromAssignments(assignments) {
  return [
    ...new Set(
      (assignments || [])
        .map((row) => normalizeProductCode(row?.productCode))
        .filter(Boolean),
    ),
  ];
}

function assignmentHasClassScope(assignment) {
  if (Array.isArray(assignment?.classLicenses) && assignment.classLicenses.length) return true;
  const from = parseInt(String(assignment?.classesFrom ?? ''), 10);
  const to = parseInt(String(assignment?.classesTo ?? ''), 10);
  return Number.isFinite(from) && Number.isFinite(to);
}

function assignmentProductMatchesAssessment(assignment, assessment) {
  const licensed = normalizeProductCode(assignment?.productCode);
  const rowProduct = String(assessment?.productCode || '').trim().toUpperCase();
  const rowName = String(assessment?.productName || '').trim();
  if (!licensed || !rowProduct) return false;
  return (
    licensed === rowProduct ||
    productCodesMatchCatalog(licensed, rowProduct, rowName) ||
    productCodesMatchCatalog(rowProduct, licensed, '', rowName)
  );
}

/** True when assessment.productCode matches any of the school's licensed programs. */
function assessmentMatchesSchoolProducts(assessment, schoolProductCodes) {
  const rowProduct = String(assessment?.productCode || '').trim().toUpperCase();
  const rowName = String(assessment?.productName || '').trim();
  if (!rowProduct || !Array.isArray(schoolProductCodes) || !schoolProductCodes.length) {
    return false;
  }
  return schoolProductCodes.some((code) => {
    const licensed = String(code || '').trim().toUpperCase();
    if (!licensed) return false;
    return (
      licensed === rowProduct ||
      productCodesMatchCatalog(licensed, rowProduct, rowName) ||
      productCodesMatchCatalog(rowProduct, licensed, '', rowName)
    );
  });
}

function omrClassNumbersMatch(a, b) {
  const left = normalizeClassNumberLabel(a);
  const right = normalizeClassNumberLabel(b);
  if (!left || !right) return false;
  return left === right;
}

/**
 * Subjects / stream tags licensed for one class on a product assignment.
 * - null  → no class-slot structure (range-only / product-only license)
 * - []    → class slot exists but no streams/subjects tagged (deny stream papers)
 * - [...] → must match assessment.stream / assessment.subject (e.g. MPC)
 */
function subjectsOnAssignmentClassSlot(assignment, classNumber) {
  const cn = String(classNumber ?? '').trim();
  if (!Array.isArray(assignment?.classLicenses) || !assignment.classLicenses.length) {
    return null;
  }
  const slot = assignment.classLicenses.find(
    (l) =>
      String(l.classNumber) === cn ||
      String(l.classNumber).replace(/\D/g, '') === cn.replace(/\D/g, ''),
  );
  if (!slot) return [];
  return Array.isArray(slot.subjects)
    ? slot.subjects.map((s) => String(s || '').trim()).filter(Boolean)
    : [];
}

function allSubjectsOnAssignment(assignment) {
  return (assignment?.classLicenses || []).flatMap((l) =>
    Array.isArray(l.subjects) ? l.subjects.map((s) => String(s || '').trim()).filter(Boolean) : [],
  );
}

function assessmentStreamTag(assessment) {
  const stream = String(assessment?.stream || '').trim();
  if (stream) return stream;
  const subject = String(assessment?.subject || '').trim();
  if (subject && isAcademicStreamCode(subject)) return subject;
  // Infer from titles like "6th Eduapt OT-2 MPC" when stream was left blank.
  const hay = `${assessment?.name || ''} ${assessment?.examName || ''} ${assessment?.testName || ''} ${subject}`;
  const codes = [...ACADEMIC_STREAM_OPTIONS].sort((a, b) => b.length - a.length);
  for (const code of codes) {
    if (new RegExp(`(?:^|[^A-Za-z])${code}(?:[^A-Za-z]|$)`, 'i').test(hay)) {
      return code;
    }
  }
  return subject;
}

/**
 * Paper is visible only when its product (and class + stream, when licensed)
 * is assigned to this school — not the full product catalog.
 * Stream examples: MPC = Maths+Physics+Chemistry, MBIPC, MP, …
 *
 * MBIPC (Maths+Biology+Physics+Chemistry) must NOT unlock MPC. Empty or
 * missing subject tags on a class slot no longer mean “every stream”.
 */
function assessmentMatchesAssignments(assessment, assignments) {
  if (!assessment || !Array.isArray(assignments) || !assignments.length) return false;
  const classNum = String(assessment.classNumber || '').trim();
  const streamTag = assessmentStreamTag(assessment);
  const paperHasStream = isAcademicStreamCode(streamTag);
  return assignments.some((row) => {
    if (!assignmentProductMatchesAssessment(row, assessment)) return false;

    const scopedSubjects = classNum ? subjectsOnAssignmentClassSlot(row, classNum) : null;
    const anySubjects = allSubjectsOnAssignment(row);

    // Product-only / no class structure: stream papers need an explicit stream
    // tag somewhere on the assignment; never open every stream by default.
    if (!classNum || !assignmentHasClassScope(row)) {
      if (!paperHasStream) return true;
      if (!anySubjects.length) return false;
      return isOmrStreamLicensedForSchool(streamTag, anySubjects);
    }

    if (!classLicensedInAssignment(row, classNum)) return false;

    // Class not in slots → deny. Empty subjects on the slot → deny stream papers.
    if (Array.isArray(scopedSubjects)) {
      if (!scopedSubjects.length) return !paperHasStream;
      return isOmrStreamLicensedForSchool(streamTag, scopedSubjects);
    }

    // Range license without classLicenses rows — use any tagged subjects, else
    // deny stream-coded OMR so leftover MPC cannot reopen under MBIPC schools.
    if (paperHasStream) {
      if (!anySubjects.length) return false;
      return isOmrStreamLicensedForSchool(streamTag, anySubjects);
    }
    return true;
  });
}

function assessmentMatchesSchoolAccess(assessment, schoolAccess) {
  if (Array.isArray(schoolAccess?.assignments) && schoolAccess.assignments.length) {
    return assessmentMatchesAssignments(assessment, schoolAccess.assignments);
  }
  return assessmentMatchesSchoolProducts(assessment, schoolAccess?.codes || []);
}

function emptyOmrAccess(schoolAdminId = null) {
  return { schoolAdminId, codes: [], assignments: [] };
}

/** School product license used for OMR visibility (same programs as My Programs). */
async function loadSchoolProductAccess(adminId) {
  if (!adminId) return emptyOmrAccess();
  try {
    // Prefer School.productAssignments (or admin-only when school has none).
    // Do NOT fall back to getProductAssignmentsForAdmin — that merges school+admin
    // and used to reopen leftover MPC tags after a school was narrowed to MBIPC.
    const rows = await getExplicitProductAssignmentsForAdmin(adminId);
    const list = Array.isArray(rows) ? rows : [];
    if (list.length) {
      return {
        schoolAdminId: adminId,
        codes: productCodesFromAssignments(list),
        assignments: list,
      };
    }

    // productCodes-only schools: product visibility without stream tags.
    // Stream-coded OMR stays hidden until MBIPC/MPC is set on the assignment.
    const codes = await resolveProductCodesForAdmin(adminId);
    return {
      schoolAdminId: adminId,
      codes: codes || [],
      assignments: (codes || []).map((productCode) => ({
        productCode,
        classesFrom: '',
        classesTo: '',
        maxStrength: 1,
        classLicenses: [],
      })),
    };
  } catch (err) {
    console.error('loadSchoolProductAccess', err);
    return emptyOmrAccess(adminId);
  }
}

/**
 * Teacher OMR access is school-linked only (same programs/streams as school admin).
 * Individual teacher product/stream assignments do not narrow OMR papers —
 * every teacher at the school sees the school's licensed assessments.
 */
async function loadTeacherOmrAccess(req) {
  const schoolAdminId = await resolveSchoolAdminIdForTeacher(req.user);
  if (!schoolAdminId) return emptyOmrAccess();
  return loadSchoolProductAccess(schoolAdminId);
}

async function schoolCanAccessOmrAssessment(adminId, assessment) {
  if (!adminId || !assessment) return false;
  const access = await loadSchoolProductAccess(adminId);
  return assessmentMatchesSchoolAccess(assessment, access);
}

async function teacherCanAccessOmrAssessment(req, assessment) {
  if (!assessment) return false;
  const access = await loadTeacherOmrAccess(req);
  return assessmentMatchesSchoolAccess(assessment, access);
}

function normalizeOmrRoll(roll) {
  return String(roll || '').trim().toUpperCase();
}

/** Stored rolls that are the same student as `roll` ("8" = "08" = "008"). */
function omrRollQuery(roll) {
  const key = rosterRollKey(roll);
  return /^\d+$/.test(key) ? { $regex: new RegExp(`^0*${key}$`) }
    : { $regex: new RegExp(`^${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') };
}

/** Rolls already stored for this assessment at this school (excludes error rows). */
async function loadScannedRollSet(assessmentId, schoolAdminId, section) {
  if (!assessmentId || !schoolAdminId) return new Set();
  const normalizedSection = String(section || '').trim().toUpperCase();
  const rows = await OmrSheetResult.find({
    assessmentId,
    schoolAdminId,
    section: normalizedSection || { $in: [null, ''] },
    status: { $in: ['pending', 'processed', 'manual'] },
    rollNumber: { $exists: true, $nin: [null, ''] },
  })
    .select('rollNumber')
    .lean();
  return new Set(rows.map((r) => rosterRollKey(r.rollNumber)).filter(Boolean));
}

async function isRollAlreadyScanned(assessmentId, schoolAdminId, rollNumber, section) {
  const roll = normalizeOmrRoll(rollNumber);
  if (!roll || !assessmentId || !schoolAdminId) return false;
  const normalizedSection = String(section || '').trim().toUpperCase();
  const existing = await OmrSheetResult.findOne({
    assessmentId,
    schoolAdminId,
    section: normalizedSection || { $in: [null, ''] },
    status: { $in: ['pending', 'processed', 'manual'] },
    rollNumber: omrRollQuery(roll),
  })
    .select('_id')
    .lean();
  return Boolean(existing);
}

/** Looks up a student within a school by roll number (or username
 * fallback), for the "Student not found" / roll-number validation step. */
const findStudentByRollNumber = findOmrStudent;

export async function getTeacherOmrRoster(req, res) {
  try {
    if (req.user?.role !== 'teacher') return res.status(403).json({ message: 'Only teachers can manage OMR rosters' });
    const schoolAdminId = await resolveSchoolAdminIdForTeacher(req.user);
    if (!schoolAdminId) return res.status(403).json({ message: 'School not linked to teacher' });
    const roster = await OmrRoster.findOne({ schoolAdminId }).lean();
    const profile = (await resolveSchoolProfiles([String(schoolAdminId)])).get(String(schoolAdminId));
    return res.json({ data: { schoolName: roster?.schoolName || profile?.schoolName || '',
      state: roster?.state || profile?.state || '', students: roster?.students || [], updatedAt: roster?.updatedAt,
      version: roster?.__v ?? -1, revision: rosterRevision(roster) } });
  } catch (error) { return res.status(500).json({ message: 'Could not load the student list' }); }
}

export async function importTeacherOmrRoster(req, res) {
  try {
    if (req.user?.role !== 'teacher') return res.status(403).json({ message: 'Only teachers can manage OMR rosters' });
    const schoolAdminId = await resolveSchoolAdminIdForTeacher(req.user);
    if (!schoolAdminId) return res.status(403).json({ message: 'School not linked to teacher' });
    if (!req.file?.buffer) return res.status(400).json({ message: 'Choose an Excel or CSV student list' });
    const parsed = parseOmrRoster(req.file.buffer);
    const existing = await OmrRoster.findOne({ schoolAdminId });
    const profile = (await resolveSchoolProfiles([String(schoolAdminId)])).get(String(schoolAdminId));
    const state = normalizeOmrState(req.body?.state || parsed.state || existing?.state || profile?.state);
    const schoolName = parsed.schoolName || existing?.schoolName || profile?.schoolName || '';
    const preview = { schoolName, linkedSchoolName: profile?.schoolName || '', state,
      count: parsed.students.length, students: parsed.students.slice(0, 20), version: existing?.__v ?? -1, revision: rosterRevision(existing) };
    if (req.body?.preview === 'true') return res.json({ data: preview });
    if (!state || state.length > 80) return res.status(400).json({ message: 'Enter the school state for state rankings' });
    if (req.body?.revision !== undefined) assertRosterRevision(existing, req.body.revision);
    if (req.body?.version !== undefined) {
      if (!existing || Number(req.body.version) === -1) {
        if (Number(req.body.version) !== (existing?.__v ?? -1)) return res.status(409).json({ message: 'The list changed in another login. Preview the file again.' });
      } else assertRosterVersion(existing, req.body.version);
    }
    // The validated file is the complete school roster. Replace the array in one
    // atomic document save so failed uploads leave the previous roster intact.
    if (existing) await clearOmrRosterNameCopies(schoolAdminId, existing.students);
    const roster = existing || new OmrRoster({ schoolAdminId });
    roster.schoolName = schoolName;
    roster.state = state;
    roster.students = parsed.students;
    roster.updatedBy = req.user.id || req.user._id || req.user.userId;
    roster.uploadedBy = roster.updatedBy;
    roster.uploadedAt = new Date();
    roster.sourceFileName = String(req.file.originalname || '').slice(0, 255);
    await roster.save();
    let updatedResults;
    try {
      const sheets = await OmrSheetResult.find({ schoolAdminId, rollNumber: { $in: parsed.students.map(s => s.rollNumber) } })
        .select('_id rollNumber classNumber section').lean();
      const ops = sheets.flatMap(sheet => {
        const match = matchRosterStudent(parsed.students, sheet.rollNumber, sheet.classNumber, sheet.section);
        return match ? [{ updateOne: { filter: { _id: sheet._id, schoolAdminId },
          update: { $unset: { studentName: 1 }, $set: { studentNameSource: 'roster', studentFound: true } } } }] : [];
      });
      if (ops.length) await OmrSheetResult.bulkWrite(ops);
      updatedResults = ops.length;
    } catch (error) {
      // The roster is already saved, and result reads hydrate names from it.
      // A secondary refresh failure must not report the upload itself as failed.
      console.warn('OMR roster saved; result-name refresh failed:', error);
    }
    return res.json({ data: { ...preview, students: parsed.students,
      totalStudents: parsed.students.length, version: roster.__v || 0, revision: rosterRevision(roster), updatedResults } });
  } catch (error) {
    const conflict = error.name === 'VersionError' || error.code === 11000;
    return res.status(conflict ? 409 : error.status || 500).json({ message: conflict
      ? 'Another teacher updated this roster. Preview your file again and retry.' : error.status ? error.message : 'Could not import the student list. Please retry.' });
  }
}

/** Same identity as a test-report card: Test Name + Program + Class + Stream.
 * CBA Mid-Term and Final Term stay separate even when they share a sheet bubble. */
function testReportGroupKey(assessment) {
  const program = String(assessment?.program || '').trim();
  const classNumber = String(assessment?.classNumber || '').trim();
  const stream = String(assessment?.stream || '').trim().toUpperCase();
  const cbaExam = isCbaOmrProgramme(assessment?.productCode, assessment?.productName)
    ? resolveStoredExamName(assessment?.productCode, assessment?.productName, assessment?.examName).examName
    : null;
  if (cbaExam) return `cba::${cbaExam}::${program}::${classNumber}::${stream}`;
  const bubbleTestName = String(assessment?.testName || '').trim();
  if (!bubbleTestName) return `paper::${String(assessment?._id || '')}`;
  return `${bubbleTestName}::${program}::${classNumber}::${stream}`;
}

function rankReleaseFlags(release) {
  return {
    stateRankReleased: Boolean(release?.stateReleased),
    nationalRankReleased: Boolean(release?.nationalReleased),
  };
}

/** Schools keep school rank. State and national stay blank until released. */
function applySchoolRankRelease(row, release) {
  if (!row) return row;
  const flags = rankReleaseFlags(release);
  return {
    ...row,
    ...flags,
    rankState: flags.stateRankReleased ? (row.rankState ?? null) : null,
    rankNational: flags.nationalRankReleased ? (row.rankNational ?? null) : null,
  };
}

function applyLeaderboardRelease(payload, release) {
  const stampBlock = (block) => {
    if (!block) return block;
    return {
      ...block,
      topper: block.topper ? applySchoolRankRelease(block.topper, release) : null,
      entries: (block.entries || []).map((entry) => applySchoolRankRelease(entry, release)),
    };
  };
  return {
    ...payload,
    ...rankReleaseFlags(release),
    overall: stampBlock(payload.overall),
    bySubject: (payload.bySubject || []).map((section) => ({
      ...stampBlock(section),
      subject: section.subject,
    })),
    schools: (payload.schools || []).map((school) => applySchoolRankRelease(school, release)),
  };
}

async function releasesForKeys(keys) {
  const unique = [...new Set(keys.map((key) => String(key || '').trim()).filter(Boolean))];
  if (!unique.length) return new Map();
  const rows = await OmrRankRelease.find({ key: { $in: unique } }).lean();
  return new Map(rows.map((row) => [row.key, row]));
}

function withRankRelease(group, release) {
  return { ...group, ...rankReleaseFlags(release) };
}

async function serializeReportGroups(groups) {
  const releases = await releasesForKeys(groups.map((group) => group.key));
  return groups.map((group) => withRankRelease(serializeTestReportGroup(group), releases.get(group.key)));
}

/**
 * Groups OmrAssessments that belong to the same physical test
 * (Test Name + Program + Class + Stream) so subject papers for one stream
 * combine into one report. Different streams (MPC vs MBIPC, etc.) stay as
 * separate report cards — otherwise later streams look "missing".
 *
 * Papers without a Sheet Test Name bubble still appear as single-paper
 * report groups (keyed by assessment id).
 */
function groupAssessmentsForTestReport(assessments) {
  const groups = new Map();
  for (const a of assessments) {
    const bubbleTestName = String(a.testName || '').trim();
    const program = String(a.program || '').trim();
    const classNumber = String(a.classNumber || '').trim();
    const stream = String(a.stream || '').trim().toUpperCase();
    const cbaExam = isCbaOmrProgramme(a.productCode, a.productName)
      ? resolveStoredExamName(a.productCode, a.productName, a.examName).examName
      : null;
    let key;
    let testName;
    if (cbaExam) {
      key = testReportGroupKey(a);
      testName = cbaExam;
    } else if (bubbleTestName) {
      key = testReportGroupKey(a);
      testName = bubbleTestName;
    } else {
      const id = String(a._id);
      key = `paper::${id}`;
      testName = String(a.examName || a.name || 'Untitled paper').trim() || id;
    }
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        name: String(a.name || '').trim() || testName,
        testName,
        program,
        classNumber,
        stream,
        examDate: a.examDate || null,
        subjects: [],
        assessments: [],
      });
    }
    const group = groups.get(key);
    group.assessments.push(a);
    for (const subject of subjectsForAssessment(a)) {
      if (subject && !group.subjects.includes(subject)) group.subjects.push(subject);
    }
    if (a.examDate && (!group.examDate || new Date(a.examDate) < new Date(group.examDate))) {
      group.examDate = a.examDate;
    }
  }
  return [...groups.values()].sort(
    (a, b) =>
      new Date(b.examDate || 0) - new Date(a.examDate || 0) ||
      a.testName.localeCompare(b.testName) ||
      String(a.stream || '').localeCompare(String(b.stream || '')),
  );
}

function findTestReportGroup(groups, query = {}) {
  const key = String(query.key || '').trim();
  if (key) {
    const byKey = groups.find((g) => g.key === key);
    if (byKey) return byKey;
  }
  const testName = String(query.testName || '').trim();
  const program = String(query.program || '').trim();
  const classNumber = String(query.classNumber || '').trim();
  const stream = String(query.stream || '').trim().toUpperCase();
  if (!testName) return null;
  const exact = groups.find(
    (g) =>
      g.testName === testName &&
      g.program === program &&
      g.classNumber === classNumber &&
      String(g.stream || '').toUpperCase() === stream,
  );
  if (exact) return exact;
  // Legacy clients that omit stream: only match when a single group fits.
  if (!stream) {
    const loose = groups.filter(
      (g) => g.testName === testName && g.program === program && g.classNumber === classNumber,
    );
    if (loose.length === 1) return loose[0];
  }
  return null;
}

/**
 * Merges per-subject OmrSheetResult rows (one assessment per subject) into
 * one combined row per student, keyed by school + section + roll number —
 * mirroring the paper test-tracking sheet (School Code, School Name, Roll
 * Number, Section, one column per subject, Total, School Rank, State Rank).
 * Subject papers for the same student still combine. The same roll in another
 * section stays a separate student. A student missing a sheet for one subject
 * still gets a row, scored 0 for that subject, rather than being dropped.
 * Keying on school as well as roll keeps two schools that both use roll "101"
 * from collapsing into one row on the cross-school (super admin) report.
 */
function buildTestReportRows(assessments, sheets, schoolProfiles = new Map()) {
  const totalPossible = assessments.reduce((s, a) => s + (Number(a.totalMarks) || 0), 0);
  const assessmentById = new Map(assessments.map((a) => [String(a._id), a]));
  const responseColumns =
    assessments.length && assessments.every((a) => isCbaOmrProgramme(a.productCode, a.productName))
      ? cbaResponseColumns(assessments)
      : null;

  const byStudent = new Map();
  for (const sheet of sheets) {
    const assessment = assessmentById.get(String(sheet.assessmentId));
    if (!assessment) continue;
    const schoolAdminId = String(sheet.schoolAdminId || '');
    const sectionKey = String(sheet.section || '').trim().toUpperCase();
    const studentKey =
      String(sheet.rollNumber || '').trim() || (sheet.studentId ? String(sheet.studentId) : String(sheet._id));
    const key = `${schoolAdminId}::${sectionKey}::${studentKey}`;
    if (!byStudent.has(key)) {
      const profile = schoolProfiles.get(schoolAdminId) || null;
      byStudent.set(key, {
        schoolAdminId: schoolAdminId || null,
        schoolName: profile?.schoolName || null,
        schoolCode: profile?.schoolCode || null,
        state: profile?.state || null,
        rollNumber: sheet.rollNumber || null,
        studentName: sheet.studentName || null,
        classNumber: sheet.classNumber || null,
        section: sectionKey || null,
        marks: {},
        totalObtained: 0,
        ...(responseColumns
          ? { responses: Object.fromEntries(responseColumns.map((column) => [column.key, ''])) }
          : {}),
      });
    }
    const row = byStudent.get(key);
    if (!row.studentName && sheet.studentName) row.studentName = sheet.studentName;

    const answers =
      sheet.answers instanceof Map
        ? Object.fromEntries([...sheet.answers.entries()])
        : sheet.answers || {};
    if (responseColumns && row.responses) {
      for (const column of responseColumns) {
        if (column.assessmentId !== String(sheet.assessmentId)) continue;
        row.responses[column.key] = formatMarkedOptions(
          answers[String(column.number)] ?? answers[column.number],
        );
      }
    }
    const graded = gradeOmrAnswers(assessment, answers);
    const subjectMarks = graded.subjectMarks || {};
    const labels = Object.keys(subjectMarks);
    if (labels.length) {
      row.totalObtained += Number(graded.marksObtained) || 0;
      for (const [subject, marks] of Object.entries(subjectMarks)) {
        row.marks[subject] = {
          obtained: Math.round(((Number(row.marks[subject]?.obtained) || 0) + (Number(marks.obtained) || 0)) * 100) / 100,
          total: (Number(row.marks[subject]?.total) || 0) + (Number(marks.total) || 0),
        };
      }
    } else {
      row.totalObtained += Number(sheet.marksObtained) || 0;
      const subject = subjectsForAssessment(assessment)[0];
      row.marks[subject] = {
        obtained: Math.round(((Number(row.marks[subject]?.obtained) || 0) + (Number(sheet.marksObtained) || 0)) * 100) / 100,
        total: (Number(row.marks[subject]?.total) || 0) + (Number(sheet.totalMarks) || 0),
      };
    }
  }

  const rows = [...byStudent.values()].map((row) => {
    const total = Math.round((Number(row.totalObtained) || 0) * 100) / 100;
    const { totalObtained: _totalObtained, ...publicRow } = row;
    return {
      ...publicRow,
      total,
      totalPossible,
      percentage: totalPossible ? round1((total / totalPossible) * 100) : 0,
    };
  });

  return rankOmrScopes(rows);

}

/** Teacher-visible published/closed assessments — same window as school admin. */
async function loadTeacherVisibleAssessments(req) {
  const access = await loadTeacherOmrAccess(req);
  if (!access.schoolAdminId || !access.assignments.length) {
    return { schoolAdminId: access.schoolAdminId, assessments: [] };
  }
  const rows = await OmrAssessment.find({ status: { $in: ['published', 'closed'] } })
    .sort({ examDate: -1, updatedAt: -1 })
    .lean();
  return {
    schoolAdminId: access.schoolAdminId,
    assessments: rows.filter((row) => assessmentMatchesSchoolAccess(row, access)),
  };
}

/** Admin-visible published/closed assessments — same program + stream gate. */
async function loadAdminVisibleAssessments(req) {
  const schoolAdminId = oid(req.user.id || req.user._id);
  if (!schoolAdminId) return { schoolAdminId: null, assessments: [] };
  const access = await loadSchoolProductAccess(schoolAdminId);
  if (!access.codes.length) return { schoolAdminId, assessments: [] };
  const rows = await OmrAssessment.find({
    status: { $in: ['published', 'closed'] },
  })
    .sort({ examDate: -1, updatedAt: -1 })
    .lean();
  return {
    schoolAdminId,
    assessments: rows.filter((row) => assessmentMatchesSchoolAccess(row, access)),
  };
}

function serializeTestReportGroup(group) {
  const papers = group.assessments || [];
  const responseSheet =
    papers.length > 0 && papers.every((paper) => isCbaOmrProgramme(paper.productCode, paper.productName));
  return {
    key: group.key,
    name: group.name,
    testName: group.testName,
    program: group.program,
    classNumber: group.classNumber,
    stream: group.stream || '',
    examDate: group.examDate,
    subjects: group.subjects,
    assessmentIds: papers.map((a) => String(a._id)),
    resultFormat: responseSheet ? 'responses' : 'marks',
    ...(responseSheet ? { responseColumns: cbaResponseColumns(papers) } : {}),
  };
}

export async function listTeacherOmrTestReports(req, res) {
  try {
    const { assessments } = await loadTeacherVisibleAssessments(req);
    const groups = groupAssessmentsForTestReport(assessments);
    return res.json({ data: await serializeReportGroups(groups) });
  } catch (err) {
    console.error('listTeacherOmrTestReports', err);
    return res.status(500).json({ message: 'Failed to list test reports' });
  }
}

export async function getTeacherOmrTestReport(req, res) {
  try {
    const { schoolAdminId, assessments } = await loadTeacherVisibleAssessments(req);
    if (!schoolAdminId) return res.status(403).json({ message: 'School not linked to teacher' });

    const groups = groupAssessmentsForTestReport(assessments);
    const group = findTestReportGroup(groups, req.query);
    if (!group) {
      if (!String(req.query.testName || '').trim() && !String(req.query.key || '').trim()) {
        return res.status(400).json({ message: 'testName or key required' });
      }
      return res.status(404).json({ message: 'Test report not found' });
    }

    const assessmentIds = group.assessments.map((a) => a._id);
    const sheets = await OmrSheetResult.find({
      assessmentId: { $in: assessmentIds },
      status: { $in: ['processed', 'manual'] },
    }).lean();

    await hydrateOmrStudentNames(sheets);
    const schoolProfiles = await resolveSchoolProfiles(sheets);
    const release = (await releasesForKeys([group.key])).get(group.key);
    const rows = buildTestReportRows(group.assessments, sheets, schoolProfiles)
      .filter(row => row.schoolAdminId === String(schoolAdminId))
      .map((row) => applySchoolRankRelease(row, release));
    return res.json({
      data: {
        ...withRankRelease(serializeTestReportGroup(group), release),
        rows,
      },
    });
  } catch (err) {
    console.error('getTeacherOmrTestReport', err);
    return res.status(500).json({ message: 'Failed to load test report' });
  }
}

export async function listAdminOmrTestReports(req, res) {
  try {
    const { assessments } = await loadAdminVisibleAssessments(req);
    const groups = groupAssessmentsForTestReport(assessments);
    return res.json({ data: await serializeReportGroups(groups) });
  } catch (err) {
    console.error('listAdminOmrTestReports', err);
    return res.status(500).json({ message: 'Failed to list test reports' });
  }
}

export async function getAdminOmrTestReport(req, res) {
  try {
    const { schoolAdminId, assessments } = await loadAdminVisibleAssessments(req);

    const groups = groupAssessmentsForTestReport(assessments);
    const group = findTestReportGroup(groups, req.query);
    if (!group) {
      if (!String(req.query.testName || '').trim() && !String(req.query.key || '').trim()) {
        return res.status(400).json({ message: 'testName or key required' });
      }
      return res.status(404).json({ message: 'Test report not found' });
    }

    const assessmentIds = group.assessments.map((a) => a._id);
    const sheets = await OmrSheetResult.find({
      assessmentId: { $in: assessmentIds },
      status: { $in: ['processed', 'manual'] },
    }).lean();

    await hydrateOmrStudentNames(sheets);
    const schoolProfiles = await resolveSchoolProfiles(sheets);
    const release = (await releasesForKeys([group.key])).get(group.key);
    const rows = buildTestReportRows(group.assessments, sheets, schoolProfiles)
      .filter(row => row.schoolAdminId === String(schoolAdminId))
      .map((row) => applySchoolRankRelease(row, release));
    return res.json({
      data: {
        ...withRankRelease(serializeTestReportGroup(group), release),
        rows,
      },
    });
  } catch (err) {
    console.error('getAdminOmrTestReport', err);
    return res.status(500).json({ message: 'Failed to load test report' });
  }
}

/** Full catalogue for super admin test reports (including drafts) so papers
 * visible under Assignments also appear here — school-scoped admin/teacher
 * lists stay published/closed only. */
async function loadSuperAdminVisibleAssessments() {
  return OmrAssessment.find({ status: { $in: ['draft', 'published', 'closed'] } })
    .sort({ examDate: -1, updatedAt: -1 })
    .lean();
}

export async function listOmrTestReports(req, res) {
  try {
    const assessments = await loadSuperAdminVisibleAssessments();
    const groups = groupAssessmentsForTestReport(assessments);
    return res.json({ data: await serializeReportGroups(groups) });
  } catch (err) {
    console.error('listOmrTestReports', err);
    return res.status(500).json({ message: 'Failed to list test reports' });
  }
}

/**
 * Cross-school consolidated report for one test (testName + program + class + stream).
 * When `assessmentIds` is provided, only those assignment papers are included —
 * so a stream report never pulls sibling streams from the same class test.
 */
export async function getOmrTestReport(req, res) {
  try {
    const streamFilter = String(req.query.stream || '').trim().toUpperCase();
    const idList = String(req.query.assessmentIds || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((id) => oid(id))
      .filter(Boolean);

    let papers = [];
    let groupMeta = null;

    if (idList.length) {
      papers = await OmrAssessment.find({ _id: { $in: idList } }).lean();
      if (streamFilter) {
        papers = papers.filter((a) => String(a.stream || '').trim().toUpperCase() === streamFilter);
      }
      if (!papers.length) return res.status(404).json({ message: 'Test report not found' });
      const grouped = groupAssessmentsForTestReport(papers);
      groupMeta = grouped[0] || null;
    } else {
      const assessments = await loadSuperAdminVisibleAssessments();
      const groups = groupAssessmentsForTestReport(assessments);
      const group = findTestReportGroup(groups, req.query);
      if (!group) {
        if (!String(req.query.testName || '').trim() && !String(req.query.key || '').trim()) {
          return res.status(400).json({ message: 'testName or key required' });
        }
        return res.status(404).json({ message: 'Test report not found' });
      }
      papers = group.assessments;
      if (streamFilter) {
        papers = papers.filter((a) => String(a.stream || '').trim().toUpperCase() === streamFilter);
      }
      if (!papers.length) return res.status(404).json({ message: 'Test report not found' });
      groupMeta = { ...group, assessments: papers };
    }

    if (!groupMeta) return res.status(404).json({ message: 'Test report not found' });

    const sheets = await OmrSheetResult.find({
      assessmentId: { $in: papers.map((a) => a._id) },
      status: { $in: ['processed', 'manual'] },
    }).lean();

    await hydrateOmrStudentNames(sheets);
    const schoolProfiles = await resolveSchoolProfiles(sheets);
    const allRows = buildTestReportRows(papers, sheets, schoolProfiles);

    const schools = [...schoolProfiles.entries()]
      .map(([schoolAdminId, profile]) => ({
        schoolAdminId,
        schoolCode: profile.schoolCode || null,
        schoolName: profile.schoolName || null,
        studentsCount: allRows.filter((r) => r.schoolAdminId === schoolAdminId).length,
      }))
      .filter((s) => s.studentsCount)
      .sort((a, b) => String(a.schoolName || '').localeCompare(String(b.schoolName || '')));

    const schoolFilter = String(req.query.schoolAdminId || '').trim();
    const rows = schoolFilter ? allRows.filter((r) => r.schoolAdminId === schoolFilter) : allRows;

    const release = (await releasesForKeys([groupMeta.key])).get(groupMeta.key);
    return res.json({
      data: {
        ...withRankRelease(serializeTestReportGroup({ ...groupMeta, assessments: papers }), release),
        schools,
        rows,
      },
    });
  } catch (err) {
    console.error('getOmrTestReport', err);
    return res.status(500).json({ message: 'Failed to load test report' });
  }
}

/** Super Admin releases State rank and National rank separately for one test. */
export async function setOmrRankRelease(req, res) {
  try {
    const key = String(req.body?.key || '').trim();
    const scope = String(req.body?.scope || '').trim();
    if (!key) return res.status(400).json({ message: 'Test report key required' });
    if (scope !== 'state' && scope !== 'national') {
      return res.status(400).json({ message: 'scope must be state or national' });
    }
    const released = Boolean(req.body?.released);
    const patch = scope === 'state'
      ? { stateReleased: released, stateReleasedAt: released ? new Date() : null }
      : { nationalReleased: released, nationalReleasedAt: released ? new Date() : null };
    const doc = await OmrRankRelease.findOneAndUpdate(
      { key },
      { $set: { key, ...patch } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    ).lean();
    return res.json({ data: { key, ...rankReleaseFlags(doc) } });
  } catch (err) {
    console.error('setOmrRankRelease', err);
    return res.status(500).json({ message: 'Failed to update rank release' });
  }
}

/** Releases State and National ranks for every OMR test report at once.
 * Per-report Release / Hold on a single paper stays available afterwards. */
export async function releaseAllOmrResults(req, res) {
  try {
    const assessments = await loadSuperAdminVisibleAssessments();
    const groups = groupAssessmentsForTestReport(assessments);
    const now = new Date();
    const ops = groups
      .map((group) => String(group.key || '').trim())
      .filter(Boolean)
      .map((key) => ({
        updateOne: {
          filter: { key },
          update: {
            $set: {
              key,
              stateReleased: true,
              nationalReleased: true,
              stateReleasedAt: now,
              nationalReleasedAt: now,
            },
          },
          upsert: true,
        },
      }));
    if (ops.length) {
      await OmrRankRelease.bulkWrite(ops, { ordered: false });
    }
    return res.json({ data: { count: ops.length } });
  } catch (err) {
    console.error('releaseAllOmrResults', err);
    return res.status(500).json({ message: 'Failed to release all results' });
  }
}

export async function listTeacherOmrAssessments(req, res) {
  try {
    const access = await loadTeacherOmrAccess(req);
    if (!access.schoolAdminId || !access.assignments.length) {
      return res.json({ data: [] });
    }

    // Include closed papers so teachers can still open results after SA closes
    // the exam — school admin already lists published+closed.
    const rows = await OmrAssessment.find({ status: { $in: ['published', 'closed'] } })
      .sort({ examDate: -1, updatedAt: -1 })
      .lean();

    const queryProduct = req.query.productCode
      ? String(req.query.productCode).trim().toUpperCase()
      : null;
    const queryClass = req.query.classNumber ? String(req.query.classNumber).trim() : null;
    const querySection = req.query.section ? String(req.query.section).trim().toUpperCase() : null;

    const filtered = rows.filter((row) => {
      if (!assessmentMatchesSchoolAccess(row, access)) return false;

      const rowProduct = String(row.productCode || '').trim().toUpperCase();
      const rowClass = String(row.classNumber || '').trim();

      if (queryProduct) {
        const ok =
          productCodesMatchCatalog(queryProduct, rowProduct, row.productName) ||
          queryProduct === rowProduct;
        if (!ok) return false;
      }
      if (queryClass && !omrClassNumbersMatch(rowClass, queryClass)) return false;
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
    const access = await loadSchoolProductAccess(schoolAdminId);
    if (!access.codes.length) return res.json({ data: [] });

    const filter = { status: { $in: ['published', 'closed'] } };
    const rows = await OmrAssessment.find(filter).sort({ examDate: -1, updatedAt: -1 }).lean();

    const queryProduct = req.query.productCode
      ? String(req.query.productCode).trim().toUpperCase()
      : null;
    const queryClass = req.query.classNumber ? String(req.query.classNumber).trim() : null;

    const filtered = rows.filter((row) => {
      if (!assessmentMatchesSchoolAccess(row, access)) return false;
      if (queryClass && !omrClassNumbersMatch(row.classNumber, queryClass)) return false;
      if (queryProduct) {
        const rowProduct = String(row.productCode || '').trim().toUpperCase();
        const ok =
          productCodesMatchCatalog(queryProduct, rowProduct, row.productName) ||
          queryProduct === rowProduct;
        if (!ok) return false;
      }
      return true;
    });

    return res.json({ data: filtered.map((r) => serializeAssessment(r, req)) });
  } catch (err) {
    console.error('listAdminOmrAssessments', err);
    return res.status(500).json({ message: 'Failed to list assessments' });
  }
}

export async function listAdminOmrResults(req, res) {
  try {
    const schoolAdminId = schoolAdminIdFromValue(
      req.adminId || req.user?.userId || req.user?.id || req.user?._id,
    );
    const assessmentId = oid(req.params.id || req.query.assessmentId);
    if (!assessmentId) return res.status(400).json({ message: 'assessmentId required' });
    if (!schoolAdminId) return res.status(400).json({ message: 'Admin id required' });

    const assessment = await OmrAssessment.findById(assessmentId).lean();
    if (!assessment || !(await schoolCanAccessOmrAssessment(schoolAdminId, assessment))) {
      return res.status(404).json({ message: 'Assessment not found' });
    }

    const { rows, assessmentsById } = await findSchoolOmrSheetRows(assessment, schoolAdminId, {
      classNumber: req.query.classNumber,
      section: req.query.section,
    });
    return res.json({
      data: await serializeSheetsWithSchool(rows, req, assessment, assessmentsById, { forSchools: true }),
    });
  } catch (err) {
    console.error('listAdminOmrResults', err);
    return res.status(500).json({ message: 'Failed to list results' });
  }
}

export async function getAdminOmrLeaderboard(req, res) {
  try {
    const schoolAdminId = schoolAdminIdFromValue(
      req.adminId || req.user?.userId || req.user?.id || req.user?._id,
    );
    const assessmentId = oid(req.params.id);
    if (!assessmentId) return res.status(400).json({ message: 'assessmentId required' });
    if (!schoolAdminId) return res.status(400).json({ message: 'Admin id required' });

    const assessment = await OmrAssessment.findById(assessmentId).lean();
    if (!assessment || !(await schoolCanAccessOmrAssessment(schoolAdminId, assessment))) {
      return res.status(404).json({ message: 'Assessment not found' });
    }

    const filter = { assessmentId, schoolAdminId, status: { $in: ['processed', 'manual'] } };
    if (req.query.classNumber) filter.classNumber = String(req.query.classNumber);
    if (req.query.section) filter.section = String(req.query.section).toUpperCase();

    const sheets = await OmrSheetResult.find(filter).limit(2000).lean();
    return res.json({
      data: await schoolLeaderboardPayload(req, assessment, sheets, schoolAdminId),
    });
  } catch (err) {
    console.error('getAdminOmrLeaderboard', err);
    return res.status(500).json({ message: 'Failed to load leaderboard' });
  }
}

/** School-wide results summary across every assessment published to this admin's school. */
export async function getAdminOmrSchoolSummary(req, res) {
  try {
    const schoolAdminId = oid(req.user.id || req.user._id);
    if (!schoolAdminId) return res.status(400).json({ message: 'Admin id required' });

    const access = await loadSchoolProductAccess(schoolAdminId);
    if (!access.codes.length) {
      return res.json({
        data: {
          totalAssessments: 0,
          totalSheets: 0,
          overallAveragePercentage: 0,
          assessments: [],
        },
      });
    }

    const allAssessments = await OmrAssessment.find({
      status: { $in: ['published', 'closed'] },
    })
      .select('name subject stream classNumber examDate totalMarks productCode questions')
      .sort({ examDate: -1, updatedAt: -1 })
      .lean();
    const assessments = allAssessments.filter((a) =>
      assessmentMatchesSchoolAccess(a, access),
    );

    const assessmentIds = assessments.map((a) => a._id);
    const sheets = assessmentIds.length
      ? await OmrSheetResult.find({
          assessmentId: { $in: assessmentIds },
          schoolAdminId,
          status: { $in: ['processed', 'manual'] },
        })
          .select('assessmentId studentName rollNumber classNumber section marksObtained totalMarks percentage answers')
          .lean()
      : [];

    const byAssessment = new Map();
    for (const s of sheets) {
      const key = String(s.assessmentId);
      if (!byAssessment.has(key)) byAssessment.set(key, []);
      byAssessment.get(key).push(s);
    }

    const assessmentSummaries = assessments.map((a) => {
      const rows = byAssessment.get(String(a._id)) || [];
      const sorted = rankEntries(rows.map((r) => gradedLeaderboardEntry(r, a)));
      return {
        assessmentId: String(a._id),
        name: a.name,
        subject: a.subject,
        classNumber: a.classNumber,
        examDate: a.examDate,
        sheetsCount: rows.length,
        averagePercentage: rows.length ? round1(rows.reduce((s, r) => s + (r.percentage || 0), 0) / rows.length) : 0,
        topper: sorted[0] || null,
      };
    });

    return res.json({
      data: {
        totalAssessments: assessments.length,
        totalSheets: sheets.length,
        overallAveragePercentage: sheets.length
          ? round1(sheets.reduce((s, r) => s + (r.percentage || 0), 0) / sheets.length)
          : 0,
        assessments: assessmentSummaries,
      },
    });
  } catch (err) {
    console.error('getAdminOmrSchoolSummary', err);
    return res.status(500).json({ message: 'Failed to load school summary' });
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
    if (!(await teacherCanAccessOmrAssessment(req, assessment))) {
      return res.status(403).json({
        message: 'This OMR exam is not available for your assigned school program',
      });
    }

    const files = req.files?.length ? req.files : req.file ? [req.file] : [];
    const section = String(req.body?.section || '').trim().toUpperCase() || undefined;
    const classNumber = String(req.body?.classNumber || assessment.classNumber).trim();
    const batchId = String(req.body?.batchId || `batch_${Date.now()}`);
    const rollNumbers = parseJsonList(req.body?.rollNumbers);
    const answersList = parseJsonList(req.body?.answersList);
    const programsList = parseJsonList(req.body?.programsList);
    const testNamesList = parseJsonList(req.body?.testNamesList);
    const scanMetaList = parseJsonList(req.body?.scanMetaList);
    const storedCorrected = parseJsonList(req.body?.correctedImageUrls).map(storedOmrUploadPath);
    const sheetCount = Math.max(
      files.length,
      rollNumbers.length,
      answersList.length,
      storedCorrected.filter(Boolean).length,
    );
    if (!sheetCount) {
      return res.status(400).json({ message: 'At least one sheet image is required' });
    }
    // Camera scan already stored the corrected image during /process. Allow
    // submit with those URLs only so the phone does not re-upload full photos.
    if (files.length && files.length !== sheetCount) {
      return res.status(400).json({ message: 'Sheet images do not match the submitted sheet count' });
    }
    if (!files.length) {
      const missingImage = storedCorrected.length < sheetCount
        || storedCorrected.slice(0, sheetCount).some((p) => !p);
      if (missingImage) {
        return res.status(400).json({ message: 'At least one sheet image is required' });
      }
    }

    // Hard block: reject the whole batch if any roll was already submitted
    // for this assessment at this school (or duplicated within the batch).
    const batchRolls = Array.from({ length: sheetCount }, (_, i) => normalizeOmrRoll(rollNumbers[i]));
    const missingRolls = batchRolls.filter((r) => !r);
    if (missingRolls.length) {
      return res.status(400).json({
        message: `Enter roll number for ${missingRolls.length} sheet(s) before submitting`,
      });
    }
    const seenInBatch = new Set();
    const batchDupes = [];
    for (const roll of batchRolls) {
      if (seenInBatch.has(rosterRollKey(roll))) batchDupes.push(roll);
      else seenInBatch.add(rosterRollKey(roll));
    }
    if (batchDupes.length) {
      return res.status(409).json({
        message: `Duplicate roll(s) in this batch: ${[...new Set(batchDupes)].join(', ')}`,
        alreadyScannedRolls: [...new Set(batchDupes)],
      });
    }
    const scannedSet = await loadScannedRollSet(assessmentId, schoolAdminId, section);
    const alreadyScanned = batchRolls.filter((roll) => scannedSet.has(rosterRollKey(roll)));
    if (alreadyScanned.length) {
      const unique = [...new Set(alreadyScanned)];
      return res.status(409).json({
        message: `Already scanned · Roll ${unique.join(', ')}. Remove those sheet(s) and submit the rest.`,
        alreadyScannedRolls: unique,
      });
    }

    const assessmentProgram = normalizeProgramLabel(assessment.program) || assessment.program || null;
    const assessmentTestName = normalizeTestNameLabel(assessment.testName) || assessment.testName || null;

    const created = [];
    for (let i = 0; i < sheetCount; i++) {
      const file = files[i];
      const correctedPath = storedCorrected[i] || undefined;
      const rel = file?.filename
        ? `/uploads/omr/sheets/${file.filename}`
        : correctedPath;
      if (!rel) {
        return res.status(400).json({ message: 'At least one sheet image is required' });
      }
      const meta = scanMetaList[i] && typeof scanMetaList[i] === 'object' ? scanMetaList[i] : {};
      // programsList/testNamesList identify the paper the teacher selected.
      // Preserve the independent CV read from scan metadata for audit and
      // mismatch reporting; never disguise a bad read as a clean match.
      const scannedProgram =
        normalizeProgramLabel(meta.detectedProgram) ||
        normalizeProgramLabel(programsList[i]) ||
        undefined;
      const scannedTestName =
        normalizeTestNameLabel(meta.detectedTestName) ||
        normalizeTestNameLabel(testNamesList[i]) ||
        undefined;

      const sheet = new OmrSheetResult({
        assessmentId: assessment._id,
        schoolAdminId,
        teacherId: oid(req.user.id || req.user._id),
        rollNumber: rollNumbers[i] ? String(rollNumbers[i]).trim() : undefined,
        classNumber,
        section,
        productCode: assessment.productCode,
        imageUrl: rel,
        correctedImageUrl: correctedPath,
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
        const student = await findStudentByRollNumber(schoolAdminId, sheet.rollNumber, sheet.classNumber, sheet.section);
        sheet.studentFound = Boolean(student);
        if (student) {
          sheet.studentId = student._id;
          sheet.studentNameSource = student.nameSource;
          sheet.studentName = student.nameSource === 'roster' ? undefined : student.fullName;
        }
      }

      await sheet.save();
      created.push(sheet);
    }

    await recomputeRanks(assessment._id);
    await hydrateOmrStudentNames(created);
    return res.status(201).json({
      data: {
        batchId,
        sheets: created.map((s) => serializeSheet(s, req, assessment)),
      },
    });
  } catch (err) {
    console.error('submitTeacherOmrSheets', err);
    return res.status(500).json({ message: err.message || 'Failed to submit sheets' });
  }
}

/**
 * Runs the full OMR pipeline (perspective-correct -> template-align ->
 * enhance -> read roll number + bubbles -> validate) on a single sheet
 * photo and returns the result for the teacher to review before final
 * submit. Camera captures and gallery uploads take the exact same path —
 * no source-based branching — per the rebuilt pipeline's design (see
 * backend/omr/omr_processor.py). The raw upload is deleted for clean
 * scans; for questionable ones (failed, incomplete roll, multi-marks, low
 * confidence) it's kept in uploads/omr/raw-review/ so a reported misread
 * can be re-diagnosed against the actual source photo.
 *
 * ARCHITECTURE NOTE: OMR processing (bubble/roll decoding) currently occurs
 * during this same request as perspective correction — there's no separate
 * correction-only endpoint. backend/omr/scanner.py's scan() has no clean
 * geometry-only seam to split on (see the ARCHITECTURE NOTE at its
 * save_corrected_path write) without threading internal state across two
 * calls. The mobile client compensates by delaying commit/display of the
 * already-decoded answers until the teacher confirms correctedImageUrl on a
 * preview screen — see mobile/.../omr/scanner/OmrProcessor.ts.
 */
export async function processTeacherOmrSheet(req, res) {
  const file = req.file;
  let scan;
  let assessmentTotalQuestions = null;
  let assessmentForScan = null;
  try {
    if (!file) return res.status(400).json({ message: 'sheet image is required' });

    fs.mkdirSync(CORRECTED_DIR, { recursive: true });
    const correctedFilename = `corrected-${Date.now()}-${Math.round(Math.random() * 1e9)}.jpg`;
    const correctedPath = path.join(CORRECTED_DIR, correctedFilename);

    let manualQuad = null;
    if (req.body?.manualQuad) {
      try {
        const parsed = JSON.parse(req.body.manualQuad);
        if (Array.isArray(parsed) && parsed.length === 4) manualQuad = parsed;
      } catch {
        // Malformed payload — fall through to automatic detection.
      }
    }

    const assessmentId = oid(req.body?.assessmentId);
    if (assessmentId) {
      assessmentForScan = await OmrAssessment.findById(assessmentId)
        .select('program testName classNumber totalQuestions questions rollNumberLength rollNumberAlignment')
        .lean();
      assessmentTotalQuestions = Number(assessmentForScan?.totalQuestions) || null;
    }

    console.log(`[omr-debug] API_REQUEST_START file=${file.path} size=${file.size} manualQuad=${manualQuad ? 'yes' : 'no'}`);
    req.onOmrProgress?.(10, 'Upload and assessment loaded');
    scan = await processOmrSheet(file.path, {
      onProgress: req.onOmrProgress,
      manualQuad,
      correctedOutputPath: correctedPath,
      rollLength: Number.isInteger(assessmentForScan?.rollNumberLength)
        ? assessmentForScan.rollNumberLength
        : undefined,
      rollAlignment: assessmentForScan?.rollNumberAlignment,
      totalQuestions: assessmentTotalQuestions,
    });
    console.log(
      `[omr-debug] SCAN_RESULT ok=${scan?.ok} status=${scan?.status ?? '-'} error=${scan?.error ?? '-'} ` +
        `missingCorners=${JSON.stringify(scan?.missingCorners || [])} correctedImageSaved=${scan?.correctedImageSaved} ` +
        `warpLock=${scan?.warpLock ?? '-'} qualityScore=${scan?.qualityScore ?? '-'} scanConfidence=${scan?.scanConfidence ?? '-'} ` +
        `answeredCount=${scan?.answeredCount ?? '-'} uncertainCount=${Array.isArray(scan?.uncertain) ? scan.uncertain.length : '-'}`,
    );

    req.onOmrProgress?.(90, scan?.ok ? 'Recognition complete; validating student and assessment' : 'Scan rejected; preparing review result');
    const correctedImageUrl = scan?.correctedImageSaved
      ? absoluteUploadUrl(req, `/uploads/omr/corrected/${correctedFilename}`)
      : undefined;
    console.log(
      `[omr-debug] correctedImageUrl=${correctedImageUrl ? 'present' : 'missing'}` +
        (correctedImageUrl ? ` type=${correctedImageUrl.startsWith('http') ? 'absolute-url' : 'relative-path'}` : ''),
    );

    let assessmentProgram = null;
    let assessmentTestName = null;
    if (assessmentForScan) {
      assessmentProgram = normalizeProgramLabel(assessmentForScan.program) || assessmentForScan.program || null;
      assessmentTestName =
        normalizeTestNameLabel(assessmentForScan.testName) || assessmentForScan.testName || null;
    }

    if (!scan.ok) {
      console.warn(
        '[omr-process] fail',
        scan.status || 'unreadable',
        scan.error || scan.message || '-',
      );
      console.log(
        `[omr-debug] API_RESPONSE_STATUS=${scan.status ?? '-'} API_RESPONSE_ERROR=${scan.error ?? scan.message ?? '-'} HTTP=200`,
      );
      return res.json({ data: { ...scan, correctedImageUrl } });
    }

    console.log(
      '[omr-process]',
      `roll=${scan.rollNumber || '-'} complete=${scan.rollNumberComplete}`,
      `program=${scan.program || '-'} test=${scan.testName || '-'}`,
      `conf=${scan.scanConfidence} answered=${scan.answeredCount}`,
    );

    // Program and test are selected before capture and identify the assessment
    // whose answer key is used.  A weak physical-header read must never replace
    // that authoritative selection (for example, an OT-1 ring being sampled
    // one row low and displayed as OT-4). Keep the optical values separately
    // for support diagnostics and return the selected values to the app.
    const detectedProgram = scan.program || null;
    const detectedTestName = scan.testName || null;

    // Program/test bubbles validate the assessment the teacher already chose.
    // Never reject a usable sheet on a weak or ambiguous header guess.
    const scanWarnings = Array.isArray(scan.warnings) ? scan.warnings : [];
    const programHeaderTrusted = headerBubbleReadable(
      scan.programConfidence,
      scanWarnings,
      'program-ambiguous',
      0.65,
    );
    const testNameHeaderTrusted = headerBubbleReadable(
      scan.testNameConfidence,
      scanWarnings,
      'test-name-ambiguous',
      0.45,
    );
    const programMismatch = Boolean(
      programHeaderTrusted &&
        assessmentProgram &&
        detectedProgram &&
        normalizeProgramLabel(detectedProgram) !== assessmentProgram,
    );
    const testNameMismatch = Boolean(
      testNameHeaderTrusted &&
        assessmentTestName &&
        detectedTestName &&
        normalizeTestNameLabel(detectedTestName) !== assessmentTestName,
    );
    const rollNeedsReview = Boolean(
      !scan.rollNumberComplete ||
        (scan.rollNumber &&
          Number.isFinite(Number(scan.rollNumberConfidence)) &&
          Number(scan.rollNumberConfidence) < 0.72),
    );

    let studentFound = null;
    let studentName = null;
    let studentNameSource;
    const schoolAdminId = await resolveSchoolAdminIdForTeacher(req.user);
    let alreadyScanned = false;
    if (scan.rollNumberComplete && scan.rollNumber) {
      if (schoolAdminId && assessmentId) {
        alreadyScanned = await isRollAlreadyScanned(
          assessmentId,
          schoolAdminId,
          scan.rollNumber,
          req.body?.section,
        );
      }
      if (!alreadyScanned) {
        const student = await findStudentByRollNumber(
          schoolAdminId,
          scan.rollNumber,
          assessmentForScan?.classNumber,
          req.body?.section,
        );
        studentFound = Boolean(student);
        studentName = student?.fullName || null;
        studentNameSource = student?.nameSource;
      }
    }

    return res.json({
      data: {
        ...scan,
        program: assessmentProgram || detectedProgram,
        testName: assessmentTestName || detectedTestName,
        detectedProgram,
        detectedTestName,
        assessmentProgram,
        assessmentTestName,
        programMismatch,
        testNameMismatch,
        rollNeedsReview,
        correctedImageUrl,
        studentFound,
        studentName,
        studentNameSource,
        schoolAdminId: schoolAdminId ? String(schoolAdminId) : undefined,
        classNumber: assessmentForScan?.classNumber,
        section: req.body?.section || '',
        alreadyScanned,
      },
    });
  } catch (err) {
    console.error('processTeacherOmrSheet', err);
    return res.status(500).json({ message: err.message || 'Failed to scan sheet' });
  } finally {
    if (file?.path && !req.preserveOmrInput) {
      if (scanLooksProblematic(scan, assessmentTotalQuestions, assessmentForScan?.questions)) {
        keepRawForReview(file.path);
      } else {
        fs.unlink(file.path, () => {});
      }
    }
  }
}

/**
 * Cheap per-frame check for the LIVE camera framing loop, called several
 * times a second while the teacher aims the camera before any full
 * capture. Never persists a file — thrown-away frames don't need disk I/O.
 * Always 200s with { data: {...} }; a bad frame is a normal polling
 * outcome, not an HTTP error.
 */
export async function detectLiveTeacherOmrSheet(req, res) {
  const file = req.file;
  try {
    if (!file) return res.status(400).json({ message: 'sheet image is required' });
    const result = await detectLive(file.path);
    return res.json({ data: result });
  } catch (err) {
    console.error('detectLiveTeacherOmrSheet', err);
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
    if (req.user?.role === 'teacher') {
      const schoolId = await resolveSchoolAdminIdForTeacher(req.user);
      if (!schoolId || String(schoolId) !== String(sheet.schoolAdminId)) return res.status(404).json({ message: 'Sheet not found' });
    }
    const assessment = await OmrAssessment.findById(sheet.assessmentId);
    if (!assessment) return res.status(404).json({ message: 'Assessment not found' });

    const body = req.body || {};
    if (body.rollNumber != null) {
      const nextRoll = normalizeOmrRoll(body.rollNumber);
      const targetSection = String(body.section ?? sheet.section ?? '').trim().toUpperCase();
      if (nextRoll) {
        const duplicate = await OmrSheetResult.findOne({
          _id: { $ne: sheet._id },
          assessmentId: sheet.assessmentId,
          schoolAdminId: sheet.schoolAdminId,
          section: targetSection || { $in: [null, ''] },
          status: { $in: ['pending', 'processed', 'manual'] },
          rollNumber: omrRollQuery(nextRoll),
        })
          .select('_id')
          .lean();
        if (duplicate) {
          return res.status(409).json({
            message: `Already scanned · Roll ${nextRoll}`,
            alreadyScannedRolls: [nextRoll],
          });
        }
      }
      sheet.rollNumber = String(body.rollNumber).trim();
    }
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

    const student = await findStudentByRollNumber(sheet.schoolAdminId, sheet.rollNumber, sheet.classNumber, sheet.section);
    sheet.studentFound = Boolean(student);
    sheet.studentId = student?._id || undefined;
    sheet.studentName = student?.fullName || (body.studentName != null ? String(body.studentName).trim() :
      body.rollNumber != null ? undefined : sheet.studentName);
    sheet.studentNameSource = student?.nameSource || (body.studentName != null ? 'manual' : sheet.studentNameSource);
    if (sheet.studentNameSource === 'roster') sheet.studentName = undefined;

    await sheet.save();
    await recomputeRanks(sheet.assessmentId);
    await hydrateOmrStudentNames([sheet]);
    return res.json({ data: serializeSheet(sheet, req, assessment) });
  } catch (err) {
    console.error('updateOmrSheetResult', err);
    return res.status(500).json({ message: 'Failed to update sheet' });
  }
}

/** Super Admin hard-delete: removing the single source result makes it
 * disappear from Super Admin, school Admin, Teacher and Student queries. */
export async function deleteOmrSheetResult(req, res) {
  try {
    const sheetId = oid(req.params.sheetId);
    if (!sheetId) return res.status(400).json({ message: 'Valid sheet id required' });

    const sheet = await OmrSheetResult.findById(sheetId).lean();
    if (!sheet) return res.status(404).json({ message: 'Scanned sheet not found' });

    const deleted = await OmrSheetResult.deleteOne({ _id: sheetId });
    if (!deleted.deletedCount) return res.status(404).json({ message: 'Scanned sheet not found' });

    await deleteOmrStoredFiles(sheet.imageUrl, sheet.correctedImageUrl);
    await recomputeRanks(sheet.assessmentId);
    return res.json({ data: { id: String(sheetId), deleted: true } });
  } catch (err) {
    console.error('deleteOmrSheetResult', err);
    return res.status(500).json({ message: 'Failed to delete scanned sheet' });
  }
}

/** Super Admin: delete many scanned sheets in one request. */
export async function deleteOmrSheetResults(req, res) {
  try {
    const ids = [...new Set(
      (Array.isArray(req.body?.sheetIds) ? req.body.sheetIds : [])
        .map((id) => oid(id))
        .filter(Boolean)
        .map((id) => String(id)),
    )];
    if (!ids.length) return res.status(400).json({ message: 'Select at least one scanned sheet' });
    if (ids.length > 500) return res.status(400).json({ message: 'Delete at most 500 sheets at a time' });

    const sheets = await OmrSheetResult.find({ _id: { $in: ids } })
      .select('_id assessmentId imageUrl correctedImageUrl')
      .lean();
    if (!sheets.length) return res.status(404).json({ message: 'Scanned sheets not found' });

    await OmrSheetResult.deleteMany({ _id: { $in: sheets.map((sheet) => sheet._id) } });
    await Promise.all(sheets.map((sheet) => deleteOmrStoredFiles(sheet.imageUrl, sheet.correctedImageUrl)));
    const assessmentIds = [...new Set(sheets.map((sheet) => String(sheet.assessmentId || '')).filter(Boolean))];
    for (const assessmentId of assessmentIds) {
      await recomputeRanks(assessmentId);
    }
    return res.json({
      data: { deleted: sheets.length, ids: sheets.map((sheet) => String(sheet._id)) },
    });
  } catch (err) {
    console.error('deleteOmrSheetResults', err);
    return res.status(500).json({ message: 'Failed to delete scanned sheets' });
  }
}

async function sumDirectoryBytes(dirPath) {
  let total = 0;
  let files = 0;
  async function walk(current) {
    let entries;
    try {
      entries = await fs.promises.readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
        continue;
      }
      if (!entry.isFile()) continue;
      try {
        const st = await fs.promises.stat(full);
        total += st.size;
        files += 1;
      } catch {
        /* ignore missing/race */
      }
    }
  }
  await walk(dirPath);
  return { bytes: total, files };
}

function formatGb(bytes) {
  return Number(((Number(bytes) || 0) / 1024 ** 3).toFixed(2));
}

/** Disk usage for OMR scan photos (not answer keys / question papers). */
export async function getOmrStorageStats(req, res) {
  try {
    const [sheets, corrected, rawReview] = await Promise.all([
      sumDirectoryBytes(SHEETS_DIR),
      sumDirectoryBytes(CORRECTED_DIR),
      sumDirectoryBytes(RAW_REVIEW_DIR),
    ]);
    const submittedWithPhotos = await OmrSheetResult.countDocuments({
      status: { $in: ['processed', 'manual'] },
      $or: [
        { imageUrl: { $exists: true, $nin: [null, ''] } },
        { correctedImageUrl: { $exists: true, $nin: [null, ''] } },
      ],
    });
    const totalBytes = sheets.bytes + corrected.bytes + rawReview.bytes;
    return res.json({
      data: {
        sheetsBytes: sheets.bytes,
        sheetsFiles: sheets.files,
        sheetsGb: formatGb(sheets.bytes),
        correctedBytes: corrected.bytes,
        correctedFiles: corrected.files,
        correctedGb: formatGb(corrected.bytes),
        rawReviewBytes: rawReview.bytes,
        rawReviewFiles: rawReview.files,
        rawReviewGb: formatGb(rawReview.bytes),
        totalBytes,
        totalGb: formatGb(totalBytes),
        submittedSheetsWithPhotos: submittedWithPhotos,
      },
    });
  } catch (err) {
    console.error('getOmrStorageStats', err);
    return res.status(500).json({ message: 'Failed to read OMR storage stats' });
  }
}

const OMR_PHOTO_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

async function protectedOmrPhotoPaths() {
  // A finished review or failed job stays in that state after the teacher submits
  // the sheet. Treating those as still running blocked every submitted photo.
  // Only a scan that has not finished yet may keep its file.
  const activeJobs = await OmrScanJob.find({
    state: { $in: ['QUEUED', 'PROCESSING', 'VALIDATING'] },
  })
    .select('input.file.path result.correctedImageUrl')
    .lean();

  const protectedPaths = new Set();
  for (const job of activeJobs) {
    const inputPath = job?.input?.file?.path ? path.resolve(String(job.input.file.path)) : null;
    if (inputPath) protectedPaths.add(inputPath);
    const corrected = localOmrFilePath(job?.result?.correctedImageUrl);
    if (corrected) protectedPaths.add(corrected);
  }
  return protectedPaths;
}

/** Drop leftover scan originals in raw-review once they are older than the cutoff. */
async function sweepRawReviewOlderThan(cutoff, protectedPaths) {
  let deletedFiles = 0;
  let names = [];
  try {
    names = await fs.promises.readdir(RAW_REVIEW_DIR);
  } catch (err) {
    if (err?.code === 'ENOENT') return 0;
    throw err;
  }
  for (const name of names) {
    const filePath = path.join(RAW_REVIEW_DIR, name);
    if (protectedPaths.has(filePath)) continue;
    let stat;
    try {
      stat = await fs.promises.stat(filePath);
    } catch {
      continue;
    }
    if (!stat.isFile() || stat.mtimeMs >= cutoff.getTime()) continue;
    try {
      await fs.promises.unlink(filePath);
      deletedFiles += 1;
    } catch (err) {
      if (err?.code !== 'ENOENT') {
        console.error('Failed to delete old OMR raw-review file', filePath, err);
      }
    }
  }
  return deletedFiles;
}

/**
 * Delete photos for already submitted/graded sheets.
 * Answers, scores, and ranks stay. Scans still queued or running are protected.
 * Pass olderThan to keep photos newer than that date (auto 7-day cleanup).
 */
export async function purgeSubmittedOmrPhotos({ olderThan = null } = {}) {
  const protectedPaths = await protectedOmrPhotoPaths();
  const filter = {
    status: { $in: ['processed', 'manual'] },
    $or: [
      { imageUrl: { $exists: true, $nin: [null, ''] } },
      { correctedImageUrl: { $exists: true, $nin: [null, ''] } },
    ],
  };
  if (olderThan instanceof Date && !Number.isNaN(olderThan.getTime())) {
    filter.createdAt = { $lt: olderThan };
  }

  const sheets = await OmrSheetResult.find(filter)
    .select('_id imageUrl correctedImageUrl')
    .lean();

  let deletedFiles = 0;
  let clearedSheets = 0;
  let skippedProtected = 0;
  const idsToClear = [];
  const filesToDelete = [];

  for (const sheet of sheets) {
    const candidates = [sheet.imageUrl, sheet.correctedImageUrl]
      .map(localOmrFilePath)
      .filter(Boolean);
    const unique = [...new Set(candidates)];
    if (unique.some((p) => protectedPaths.has(p))) {
      skippedProtected += 1;
      continue;
    }

    if (unique.length) {
      filesToDelete.push(sheet.imageUrl, sheet.correctedImageUrl);
      deletedFiles += unique.length;
    }
    idsToClear.push(sheet._id);
    clearedSheets += 1;
  }

  if (filesToDelete.length) {
    const uniqueFiles = [...new Set(filesToDelete)];
    const chunkSize = 40;
    for (let i = 0; i < uniqueFiles.length; i += chunkSize) {
      await deleteOmrStoredFiles(...uniqueFiles.slice(i, i + chunkSize));
    }
  }

  const idChunk = 500;
  for (let i = 0; i < idsToClear.length; i += idChunk) {
    await OmrSheetResult.updateMany(
      { _id: { $in: idsToClear.slice(i, i + idChunk) } },
      { $set: { imageUrl: '', correctedImageUrl: '' } },
    );
  }

  let rawReviewDeleted = 0;
  if (olderThan instanceof Date) {
    rawReviewDeleted = await sweepRawReviewOlderThan(olderThan, protectedPaths);
    deletedFiles += rawReviewDeleted;
  }

  return { deletedFiles, clearedSheets, skippedProtected, rawReviewDeleted };
}

/** Submitted/graded sheet photos older than 7 days. Scores stay. */
export async function purgeOmrPhotosOlderThanWeek() {
  const olderThan = new Date(Date.now() - OMR_PHOTO_RETENTION_MS);
  return purgeSubmittedOmrPhotos({ olderThan });
}

/**
 * Delete photos for already submitted/graded sheets only.
 * Answers, scores, ranks stay. Scans still queued or running are protected.
 */
export async function purgeOmrSubmittedPhotos(req, res) {
  try {
    const confirm = String(req.body?.confirm || '').trim().toLowerCase();
    if (confirm !== 'delete-submitted-photos') {
      return res.status(400).json({
        message: 'Confirm with body { "confirm": "delete-submitted-photos" }',
      });
    }

    const { deletedFiles, clearedSheets, skippedProtected } = await purgeSubmittedOmrPhotos();
    const stats = await sumDirectoryBytes(SHEETS_DIR);
    const corrected = await sumDirectoryBytes(CORRECTED_DIR);
    const rawReview = await sumDirectoryBytes(RAW_REVIEW_DIR);
    const totalBytes = stats.bytes + corrected.bytes + rawReview.bytes;

    return res.json({
      data: {
        deletedFiles,
        clearedSheets,
        skippedProtected,
        totalBytes,
        totalGb: formatGb(totalBytes),
        sheetsGb: formatGb(stats.bytes),
        correctedGb: formatGb(corrected.bytes),
        rawReviewGb: formatGb(rawReview.bytes),
      },
    });
  } catch (err) {
    console.error('purgeOmrSubmittedPhotos', err);
    return res.status(500).json({ message: 'Failed to delete submitted OMR photos' });
  }
}

export async function listStudentOmrAssessments(req, res) {
  try {
    const studentId = oid(req.user.id || req.user._id);
    const student = await User.findById(studentId)
      .select('assignedAdmin classNumber assignedClass productAssignments productCodes licensedProductCode')
      .lean();
    const schoolAdminId = oid(student?.assignedAdmin);
    if (!schoolAdminId) return res.json({ data: [] });

    const access = await loadSchoolProductAccess(schoolAdminId);
    if (!access.codes.length) return res.json({ data: [] });

    const studentAssignments = Array.isArray(student?.productAssignments)
      ? student.productAssignments
      : [];
    if (studentAssignments.length) {
      const narrowed = access.assignments.filter((schoolRow) =>
        studentAssignments.some((row) =>
          productCodesMatchCatalog(row.productCode, schoolRow.productCode),
        ),
      );
      if (!narrowed.length) return res.json({ data: [] });
      access.assignments = narrowed;
      access.codes = productCodesFromAssignments(narrowed);
    }

    const classNum = resolveStudentClassNumber(student, student.assignedClass);
    const rows = await OmrAssessment.find({ status: 'published' })
      .sort({ examDate: -1, updatedAt: -1 })
      .lean();

    const filtered = rows.filter((row) => {
      if (!assessmentMatchesSchoolAccess(row, access)) return false;
      if (classNum && row.classNumber && !omrClassNumbersMatch(row.classNumber, classNum)) {
        return false;
      }
      return true;
    });

    return res.json({ data: filtered.map((r) => serializeAssessment(r, req)) });
  } catch (err) {
    console.error('listStudentOmrAssessments', err);
    return res.status(500).json({ message: 'Failed to load assessments' });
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
      .select('name productCode classNumber subject examDate totalMarks questions testName program stream')
      .lean();
    const byId = new Map(assessments.map((a) => [String(a._id), a]));
    await hydrateOmrStudentNames(rows);
    const rankings = await assessmentRankMap(byId);
    const releases = await releasesForKeys(assessments.map((row) => testReportGroupKey(row)));

    return res.json({
      data: rows.map((r) => {
        const assessment = byId.get(String(r.assessmentId)) || null;
        return applySchoolRankRelease({
          ...serializeSheet(r, req, assessment),
          ...rankings.get(String(r._id)),
          assessment,
        }, assessment ? releases.get(testReportGroupKey(assessment)) : null);
      }),
    });
  } catch (err) {
    console.error('listStudentOmrResults', err);
    return res.status(500).json({ message: 'Failed to load results' });
  }
}

/** Students may only view the leaderboard for an assessment they have a
 * (processed/manual) result on — same access boundary as their results list. */
export async function getStudentOmrLeaderboard(req, res) {
  try {
    const studentId = oid(req.user.id || req.user._id || req.user.userId);
    const assessmentId = oid(req.params.id);
    if (!assessmentId) return res.status(400).json({ message: 'assessment id required' });

    const [ownSheet, student] = await Promise.all([
      OmrSheetResult.findOne({
        assessmentId,
        studentId,
        status: { $in: ['processed', 'manual'] },
      })
        .select('schoolAdminId')
        .lean(),
      User.findById(studentId).select('assignedAdmin').lean(),
    ]);
    if (!ownSheet) return res.status(404).json({ message: 'No result found for this assessment' });

    const schoolAdminId =
      schoolAdminIdFromValue(ownSheet.schoolAdminId) || schoolAdminIdFromValue(student?.assignedAdmin);
    if (!schoolAdminId) return res.status(404).json({ message: 'No result found for this assessment' });

    const assessment = await OmrAssessment.findById(assessmentId).lean();
    if (!assessment) return res.status(404).json({ message: 'Assessment not found' });

    const filter = {
      assessmentId,
      schoolAdminId,
      status: { $in: ['processed', 'manual'] },
    };
    if (req.query.classNumber) filter.classNumber = String(req.query.classNumber);
    if (req.query.section) filter.section = String(req.query.section).toUpperCase();

    const sheets = await OmrSheetResult.find(filter).limit(2000).lean();
    const leaderboard = await schoolLeaderboardPayload(req, assessment, sheets, schoolAdminId);
    const markMe = (entries) => entries.map((e) => ({ ...e, isMe: e.studentId === String(studentId) }));
    leaderboard.overall.entries = markMe(leaderboard.overall.entries);
    leaderboard.bySubject = leaderboard.bySubject.map((s) => ({ ...s, entries: markMe(s.entries) }));

    return res.json({ data: leaderboard });
  } catch (err) {
    console.error('getStudentOmrLeaderboard', err);
    return res.status(500).json({ message: 'Failed to load leaderboard' });
  }
}

export async function listTeacherOmrResults(req, res) {
  try {
    const assessmentId = oid(req.params.id);
    if (!assessmentId) return res.status(400).json({ message: 'assessment id required' });
    const schoolAdminId = await resolveSchoolAdminIdForTeacher(req.user);
    if (!schoolAdminId) return res.status(403).json({ message: 'School not linked to teacher' });
    const assessment = await OmrAssessment.findById(assessmentId).lean();
    if (!assessment || !(await teacherCanAccessOmrAssessment(req, assessment))) {
      return res.status(404).json({ message: 'Assessment not found' });
    }
    const { rows, assessmentsById } = await findSchoolOmrSheetRows(assessment, schoolAdminId, {
      classNumber: req.query.classNumber,
      section: req.query.section,
    });
    return res.json({
      data: await serializeSheetsWithSchool(rows, req, assessment, assessmentsById, { forSchools: true }),
    });
  } catch (err) {
    console.error('listTeacherOmrResults', err);
    return res.status(500).json({ message: 'Failed to list results' });
  }
}

export async function getTeacherOmrLeaderboard(req, res) {
  try {
    const assessmentId = oid(req.params.id);
    if (!assessmentId) return res.status(400).json({ message: 'assessment id required' });
    const assessment = await OmrAssessment.findById(assessmentId).lean();
    if (!assessment || !(await teacherCanAccessOmrAssessment(req, assessment))) {
      return res.status(404).json({ message: 'Assessment not found' });
    }

    const schoolAdminId = await resolveSchoolAdminIdForTeacher(req.user);
    if (!schoolAdminId) return res.status(403).json({ message: 'School not linked to teacher' });
    const filter = { assessmentId, schoolAdminId, status: { $in: ['processed', 'manual'] } };
    if (req.query.section) filter.section = String(req.query.section).toUpperCase();
    if (req.query.classNumber) filter.classNumber = String(req.query.classNumber);

    const sheets = await OmrSheetResult.find(filter).limit(2000).lean();
    return res.json({
      data: await schoolLeaderboardPayload(req, assessment, sheets, schoolAdminId),
    });
  } catch (err) {
    console.error('getTeacherOmrLeaderboard', err);
    return res.status(500).json({ message: 'Failed to load leaderboard' });
  }
}
