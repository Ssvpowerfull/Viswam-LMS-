import mongoose from 'mongoose';
import Exam from '../models/Exam.js';
import ExamResult from '../models/ExamResult.js';
import Question from '../models/Question.js';
import User from '../models/User.js';

function plainMap(value) {
  if (!value) return {};
  if (value instanceof Map) return Object.fromEntries(value.entries());
  if (typeof value === 'object') return { ...value };
  return {};
}

function answered(value) {
  if (value === undefined || value === null) return false;
  if (Array.isArray(value)) return value.length > 0;
  return String(value).trim() !== '';
}

export async function getExamPerformanceReport(req, res) {
  try {
    const groupBy = String(req.query.groupBy || 'student').toLowerCase();
    const allowed = new Set(['student', 'class', 'school', 'programme']);
    if (!allowed.has(groupBy)) {
      return res.status(400).json({ success: false, message: 'groupBy must be student, class, school, or programme' });
    }

    const results = await ExamResult.find({ isActive: { $ne: false } })
      .select('userId examId examTitle percentage obtainedMarks totalMarks pendingManual evaluationStatus completedAt')
      .populate('userId', 'fullName classNumber schoolName assignedAdmin')
      .populate('examId', 'productCode title assignedClasses')
      .lean();

    const adminIds = [...new Set(results.map((row) => String(row.userId?.assignedAdmin || '')).filter(Boolean))];
    const admins = adminIds.length
      ? await User.find({ _id: { $in: adminIds } }).select('schoolName fullName').lean()
      : [];
    const schoolNameByAdmin = new Map(admins.map((admin) => [String(admin._id), admin.schoolName || admin.fullName || 'School']));

    const buckets = new Map();
    for (const row of results) {
      const student = row.userId || {};
      const exam = row.examId || {};
      const school = schoolNameByAdmin.get(String(student.assignedAdmin || '')) || student.schoolName || 'School';
      const className = String(student.classNumber || 'Unassigned');
      const programme = String(exam.productCode || 'General');
      let key = 'all';
      let label = 'All';
      if (groupBy === 'student') {
        key = String(student._id || row.userId || 'unknown');
        label = student.fullName || 'Student';
      } else if (groupBy === 'class') {
        key = className;
        label = `Class ${className}`;
      } else if (groupBy === 'school') {
        key = school;
        label = school;
      } else {
        key = programme;
        label = programme;
      }

      const bucket = buckets.get(key) || {
        key,
        label,
        className: groupBy === 'student' ? className : undefined,
        school: groupBy === 'student' || groupBy === 'class' ? school : undefined,
        programme: groupBy === 'student' ? programme : undefined,
        attempts: 0,
        students: new Set(),
        percentageTotal: 0,
        obtainedMarks: 0,
        totalMarks: 0,
        pendingManual: 0,
      };
      bucket.attempts += 1;
      if (student._id) bucket.students.add(String(student._id));
      bucket.percentageTotal += Number(row.percentage) || 0;
      bucket.obtainedMarks += Number(row.obtainedMarks) || 0;
      bucket.totalMarks += Number(row.totalMarks) || 0;
      bucket.pendingManual += Number(row.pendingManual) || 0;
      buckets.set(key, bucket);
    }

    const rows = [...buckets.values()]
      .map((bucket) => ({
        key: bucket.key,
        label: bucket.label,
        className: bucket.className,
        school: bucket.school,
        programme: bucket.programme,
        attempts: bucket.attempts,
        students: bucket.students.size,
        averagePercentage: bucket.attempts
          ? Math.round((bucket.percentageTotal / bucket.attempts) * 100) / 100
          : 0,
        obtainedMarks: Math.round(bucket.obtainedMarks * 100) / 100,
        totalMarks: bucket.totalMarks,
        pendingManual: bucket.pendingManual,
      }))
      .sort((a, b) => b.averagePercentage - a.averagePercentage || a.label.localeCompare(b.label));

    return res.json({ success: true, data: { groupBy, rows } });
  } catch (error) {
    console.error('Exam performance report failed:', error);
    return res.status(500).json({ success: false, message: 'Could not build the performance report' });
  }
}

export async function listPendingExamEvaluations(req, res) {
  try {
    const results = await ExamResult.find({ evaluationStatus: 'pending_manual', isActive: { $ne: false } })
      .sort({ completedAt: -1 })
      .limit(100)
      .populate('userId', 'fullName classNumber')
      .lean();

    const examIds = [...new Set(results.map((row) => String(row.examId)))];
    const questions = examIds.length
      ? await Question.find({ exam: { $in: examIds }, questionType: 'descriptive', isActive: { $ne: false } })
          .select('exam questionText marks')
          .lean()
      : [];

    const data = results.map((row) => ({
      _id: row._id,
      examId: row.examId,
      examTitle: row.examTitle,
      studentName: row.userId?.fullName || 'Student',
      className: row.userId?.classNumber || '',
      completedAt: row.completedAt,
      answers: plainMap(row.answers),
      manualMarks: plainMap(row.manualMarks),
      questions: questions
        .filter((question) => String(question.exam) === String(row.examId))
        .map((question) => ({
          _id: question._id,
          questionText: question.questionText,
          marks: question.marks,
        })),
    }));

    return res.json({ success: true, data });
  } catch (error) {
    console.error('Pending exam evaluations failed:', error);
    return res.status(500).json({ success: false, message: 'Could not load answers waiting for marking' });
  }
}

export async function gradeDescriptiveResult(req, res) {
  try {
    const { resultId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(resultId)) {
      return res.status(400).json({ success: false, message: 'Invalid result id' });
    }
    const result = await ExamResult.findById(resultId);
    if (!result) return res.status(404).json({ success: false, message: 'Result not found' });

    const questions = await Question.find({ exam: result.examId, questionType: 'descriptive' }).lean();
    const scores = req.body?.scores && typeof req.body.scores === 'object' ? req.body.scores : {};
    const manual = plainMap(result.manualMarks);

    for (const question of questions) {
      const key = String(question._id);
      if (scores[key] === undefined || scores[key] === null || scores[key] === '') continue;
      const awarded = Number(scores[key]);
      if (!Number.isFinite(awarded) || awarded < 0) {
        return res.status(400).json({ success: false, message: 'Marks must be zero or more' });
      }
      manual[key] = Math.min(Number(question.marks) || 0, awarded);
    }

    const descriptiveAwarded = questions.reduce((sum, question) => sum + (Number(manual[String(question._id)]) || 0), 0);
    const objective = Number(result.objectiveMarks);
    const base = Number.isFinite(objective) ? objective : Number(result.obtainedMarks) || 0;
    const obtainedMarks = Math.round((base + descriptiveAwarded) * 100) / 100;
    const totalMarks = Number(result.totalMarks) || 0;
    const percentage = totalMarks > 0 ? Math.round((obtainedMarks / totalMarks) * 10000) / 100 : 0;
    const answers = plainMap(result.answers);
    const stillPending = questions.some((question) => {
      const key = String(question._id);
      return answered(answers[key]) && manual[key] === undefined;
    });

    result.manualMarks = manual;
    result.obtainedMarks = obtainedMarks;
    result.percentage = percentage;
    result.pendingManual = stillPending
      ? questions.filter((question) => answered(answers[String(question._id)]) && manual[String(question._id)] === undefined).length
      : 0;
    result.evaluationStatus = stillPending ? 'pending_manual' : 'complete';
    await result.save();

    return res.json({
      success: true,
      data: {
        _id: result._id,
        obtainedMarks: result.obtainedMarks,
        percentage: result.percentage,
        evaluationStatus: result.evaluationStatus,
        pendingManual: result.pendingManual,
      },
    });
  } catch (error) {
    console.error('Descriptive grading failed:', error);
    return res.status(500).json({ success: false, message: 'Could not save the marks' });
  }
}

export async function uploadExamPaper(req, res) {
  try {
    const { examId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(examId)) {
      return res.status(400).json({ success: false, message: 'Invalid exam id' });
    }
    if (!req.file) return res.status(400).json({ success: false, message: 'Choose a PDF or image' });
    const exam = await Exam.findById(examId);
    if (!exam) return res.status(404).json({ success: false, message: 'Exam not found' });
    const paperUrl = `${req.protocol}://${req.get('host')}/uploads/exam-papers/${req.file.filename}`;
    exam.paperUrl = paperUrl;
    await exam.save();
    return res.json({ success: true, data: { paperUrl }, message: 'Question paper uploaded' });
  } catch (error) {
    console.error('Exam paper upload failed:', error);
    return res.status(500).json({ success: false, message: 'Could not upload the question paper' });
  }
}
